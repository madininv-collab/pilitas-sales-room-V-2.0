import { z } from "zod";
import { buildConciergeContext } from "../context/build-context";
import { localParserProvider } from "../providers/local-parser";
import { requestOpenAIPresentation } from "../providers/openai";
import { TOOL_DESCRIPTORS } from "../tools/registry";
import { UnitIdSchema, SetHighlightActionSchema } from "../tools/schemas";
import { initialResidences, generalPlans } from "../../pilitas/catalog";
import { loadInventory } from "../../pilitas/inventory-source";

export interface ConciergeEnvironment {
  CONCIERGE_OPENAI_ENABLED?: string;
  OPENAI_API_KEY?: string;
  OPENAI_MODEL?: string;
  OPENAI_BASE_URL?: string;
  CONCIERGE_ALLOWED_ORIGINS?: string;
}

const RequestSchema = z.object({
  message: z.string().trim().min(1).max(1000),
  history: z.array(z.object({ author: z.enum(["visitor", "concierge"]), text: z.string().max(4000) })).max(12).default([]),
  context: z.object({
    project: z.object({ language: z.enum(["es", "en"]), currency: z.enum(["MXN", "USD"]), mode: z.enum(["presentation", "exploring"]) }),
    navigation: z.object({
      activeFacade: z.enum(["front", "rear"]), selectedResidenceId: UnitIdSchema.nullable(),
      inventoryOpen: z.boolean(), mapOpen: z.boolean(), selectedAmenityId: z.enum(["lobby", "rooftop"]).nullable(),
      experienceModal: z.object({
        isOpen: z.boolean(), activeType: z.enum(["interior", "plan", "tour", "amenity"]).nullable(),
        planView: z.enum(["color", "clean", "dimensions"]).optional(),
        galleryIndex: z.number().int().min(0).max(100).optional(),
      }),
      generalPlans: z.object({ isOpen: z.boolean(), activeIndex: z.number().int().min(0).max(7) }),
      activeHighlight: SetHighlightActionSchema.omit({ type: true }).nullable().optional(),
    }),
  }),
});

async function readJson(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Missing body");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 80_000) { await reader.cancel(); throw new Error("Body too large"); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return JSON.parse(new TextDecoder().decode(bytes));
}

export function createConciergeGateway(deps: { fetcher?: typeof fetch; inventoryLoader?: typeof loadInventory; now?: () => number } = {}) {
  const limits = new Map<string, { count: number; until: number }>();
  function consume(key: string, max: number) {
    const now = (deps.now ?? Date.now)();
    for (const [k, value] of limits) if (value.until <= now) limits.delete(k);
    const entry = limits.get(key) ?? { count: 0, until: now + 60_000 };
    if (entry.count >= max) return false;
    entry.count++;
    limits.set(key, entry);
    return true;
  }
  return async function handle(request: Request, env: ConciergeEnvironment = {}) {
    const headers = new Headers({ "Cache-Control": "no-store", Vary: "Origin" });
    const reply = (body: unknown, status = 200) => Response.json(body, { status, headers });
    const origin = request.headers.get("origin");
    const allowed = [new URL(request.url).origin, ...(env.CONCIERGE_ALLOWED_ORIGINS ?? "").split(",").map(s => s.trim()).filter(Boolean)];
    if (origin && !allowed.includes(origin)) return reply({ error: "Origin not allowed" }, 403);
    if (origin) headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Content-Type");
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (request.method !== "POST") return reply({ error: "Method not allowed" }, 405);
    if (!request.headers.get("content-type")?.includes("application/json")) return reply({ error: "JSON required" }, 415);
    // In-memory per-instance bounds; use platform-wide rate limits for a public deployment.
    if (!consume("global", 120) || !consume(`ip:${request.headers.get("cf-connecting-ip") ?? "shared"}`, 20)) {
      headers.set("Retry-After", "60");
      return reply({ error: "Too many requests" }, 429);
    }
    let input: z.infer<typeof RequestSchema>;
    try { input = RequestSchema.parse(await readJson(request)); }
    catch { return reply({ error: "Invalid request" }, 400); }

    // Never use prices, availability, capabilities or project facts supplied by the browser.
    const inventory = await (deps.inventoryLoader ?? loadInventory)().catch(() => null);
    const residences = initialResidences.map(unit => ({ ...unit, ...inventory?.units.find(item => item.id === unit.id) }));
    const nav = input.context.navigation;
    const context = buildConciergeContext({
      residences, selectedId: nav.selectedResidenceId, view: nav.activeFacade,
      exploring: input.context.project.mode === "exploring", inventoryOpen: nav.inventoryOpen, mapOpen: nav.mapOpen,
      interiorOpen: nav.experienceModal.isOpen,
      experienceView: nav.experienceModal.activeType === "plan" ? "plan" : nav.experienceModal.activeType === "tour" ? "tour" : "interior",
      selectedAmenityId: nav.selectedAmenityId, generalPlansOpen: nav.generalPlans.isOpen,
      generalPlanIndex: nav.generalPlans.activeIndex, totalGeneralPlans: generalPlans.length,
      planView: nav.experienceModal.planView, galleryIndex: nav.experienceModal.galleryIndex,
      activeHighlight: nav.activeHighlight,
      language: input.context.project.language, currency: input.context.project.currency,
      mxnPerUsd: inventory?.mxnPerUsd ?? 17.0427,
      syncStatus: inventory ? "synced" : "unavailable", updatedAt: inventory?.updatedAt ?? null,
    });
    const hasLiveTarget = Boolean(env.OPENAI_API_KEY?.trim() || env.OPENAI_BASE_URL?.trim());
    if (env.CONCIERGE_OPENAI_ENABLED === "false" || !hasLiveTarget) {
      const decision = await localParserProvider.interpret({ text: input.message, context, tools: TOOL_DESCRIPTORS });
      return reply({ providerMode: "local_rules", decision });
    }
    const controller = new AbortController();
    const abort = () => controller.abort();
    request.signal.addEventListener("abort", abort, { once: true });
    if (request.signal.aborted) controller.abort();
    const timer = setTimeout(abort, 25_000);
    try {
      const decision = await requestOpenAIPresentation({ ...input, context }, {
        apiKey: env.OPENAI_API_KEY || "ollama",
        model: env.OPENAI_MODEL,
        baseUrl: env.OPENAI_BASE_URL,
        fetcher: deps.fetcher,
        signal: controller.signal,
      });
      return reply({ providerMode: "openai", decision });
    } catch {
      // Do not leak provider responses, request headers or secrets to visitors.
      return reply({ error: "AI temporarily unavailable" }, 503);
    } finally {
      clearTimeout(timer);
      request.signal.removeEventListener("abort", abort);
    }
  };
}

export const handleConciergeRequest = createConciergeGateway();
