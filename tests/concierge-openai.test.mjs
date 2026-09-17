import assert from "node:assert/strict";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const vite = await createServer({ appType: "custom", configFile: false, root,
  resolve: { alias: { "@": root } }, server: { middlewareMode: true, hmr: false, ws: false } });
after(() => vite.close());
const { createConciergeGateway } = await vite.ssrLoadModule("/lib/concierge/server/gateway.ts");
const { createRemoteProvider } = await vite.ssrLoadModule("/lib/concierge/providers/remote.ts");
const { buildConciergeContext } = await vite.ssrLoadModule("/lib/concierge/context/build-context.ts");
const { initialResidences } = await vite.ssrLoadModule("/lib/pilitas/catalog.ts");
const { runPresentation } = await vite.ssrLoadModule("/lib/concierge/director/run-presentation.ts");
const { createConciergeEngine } = await vite.ssrLoadModule("/lib/concierge/engine.ts");
const { createSalesRoomAdapter } = await vite.ssrLoadModule("/lib/concierge/adapters/sales-room-adapter.ts");

const context = buildConciergeContext({ residences: initialResidences, selectedId: null, view: "front", exploring: true,
  inventoryOpen: false, interiorOpen: false, experienceView: "interior", selectedAmenityId: null,
  generalPlansOpen: false, generalPlanIndex: 0, totalGeneralPlans: 8, language: "es", currency: "USD",
  mxnPerUsd: 17, syncStatus: "synced", updatedAt: null });
const presentation = { kind: "presentation", steps: [
  { actions: [{ type: "select_residence", residenceId: "401" }, { type: "set_highlight", targetType: "residence", targetId: "401", label: null }], narration: "Esta es la residencia 401." },
  { actions: [{ type: "open_floor_plan", residenceId: "401" }], narration: "Aquí puedes explorar el plano." },
] };
const noInventory = async () => { throw Error("offline"); };
const request = (body = { message: "Muéstrame y explica la 401", context, history: [] }, origin = "https://room.example") => new Request("https://room.example/api/concierge", {
  method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify(body),
});
const modelResponse = value => Response.json({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(value) }] }] });

test("OpenAI gateway makes a real-format Responses call with server facts and validated actions", async () => {
  let sent;
  const gateway = createConciergeGateway({ inventoryLoader: noInventory, fetcher: async (url, options) => {
    assert.equal(url, "https://api.openai.com/v1/responses");
    assert.equal(options.headers.Authorization, "Bearer test-secret");
    sent = JSON.parse(options.body);
    return modelResponse(presentation);
  } });
  const forged = structuredClone(context);
  forged.inventory.residences[0].priceUsd = 1;
  const response = await gateway(request({ message: "Muestra la 401", context: forged, history: [] }), { OPENAI_API_KEY: "test-secret" });
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.providerMode, "openai");
  assert.equal(payload.decision.steps[0].actions[1].label, undefined);
  assert.equal(sent.store, false);
  assert.equal(sent.text.format.strict, true);
  const supplied = JSON.parse(sent.input[0].content);
  assert.equal(supplied.context.inventory.isUsingLocalBackup, true);
  assert.notEqual(supplied.context.inventory.residences[0].priceUsd, 1);
  assert.ok(!JSON.stringify(payload).includes("test-secret"));
});

test("Ollama local gateway connects via OPENAI_BASE_URL to /chat/completions with structured response", async () => {
  let calledUrl;
  let sentBody;
  const gateway = createConciergeGateway({ inventoryLoader: noInventory, fetcher: async (url, options) => {
    calledUrl = url;
    sentBody = JSON.parse(options.body);
    return Response.json({
      choices: [{ message: { content: JSON.stringify(presentation) } }],
    });
  } });
  const response = await gateway(request({ message: "Muestra la 401", context, history: [] }), {
    OPENAI_BASE_URL: "http://localhost:11434/v1",
    OPENAI_MODEL: "qwen2.5:14b",
  });
  assert.equal(response.status, 200);
  assert.equal(calledUrl, "http://localhost:11434/v1/chat/completions");
  assert.equal(sentBody.model, "qwen2.5:14b");
  assert.equal(sentBody.response_format.type, "json_object");
  const payload = await response.json();
  assert.equal(payload.providerMode, "openai");
  assert.equal(payload.decision.kind, "presentation");
  assert.equal(payload.decision.steps.length, 2);
});

test("gateway rejects malformed contexts and disallowed origins before calling OpenAI", async () => {
  let calls = 0;
  const gateway = createConciergeGateway({ inventoryLoader: noInventory, fetcher: async () => { calls++; return modelResponse(presentation); } });
  assert.equal((await gateway(request({ message: "hola", context: {} }), { OPENAI_API_KEY: "secret" })).status, 400);
  assert.equal((await gateway(request(undefined, "https://other.example"), { OPENAI_API_KEY: "secret" })).status, 403);
  assert.equal(calls, 0);
});

test("gateway supports explicit cross-origin preflight and limits requests", async () => {
  const gateway = createConciergeGateway({ inventoryLoader: noInventory });
  const response = await gateway(new Request("https://room.example/api/concierge", { method: "OPTIONS", headers: { Origin: "https://pages.example" } }), { CONCIERGE_ALLOWED_ORIGINS: "https://pages.example" });
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "https://pages.example");
  for (let i = 0; i < 20; i++) await gateway(request({ message: "hola", context: {} }));
  assert.equal((await gateway(request())).status, 429);
});

test("gateway refuses model-invented actions and never exposes upstream errors", async () => {
  const gateway = createConciergeGateway({ inventoryLoader: noInventory, fetcher: async () => modelResponse({ kind: "presentation", steps: [{ actions: [{ type: "run_script", code: "alert(1)" }], narration: "Done" }] }) });
  const response = await gateway(request(), { OPENAI_API_KEY: "secret" });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "AI temporarily unavailable" });
});

test("without a key, gateway returns the local parser and does not claim live AI", async () => {
  const gateway = createConciergeGateway({ inventoryLoader: noInventory });
  const response = await gateway(request({ message: "Muestra la 401", context }));
  const payload = await response.json();
  assert.equal(payload.providerMode, "local_rules");
  assert.equal(payload.decision.kind, "action");
});

test("explicit spending lock prevents OpenAI requests even with a configured key", async () => {
  let calls = 0;
  const gateway = createConciergeGateway({ inventoryLoader: noInventory, fetcher: async () => { calls++; throw Error("must not call"); } });
  const response = await gateway(request(), { OPENAI_API_KEY: "test-key", CONCIERGE_OPENAI_ENABLED: "false" });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).providerMode, "local_rules");
  assert.equal(calls, 0);
});

test("remote provider falls back on malformed responses but never continues an aborted turn", async () => {
  let mode;
  const provider = createRemoteProvider({ url: "/api/concierge", onMode: value => { mode = value; }, fetcher: async () => Response.json({ decision: { kind: "presentation", steps: [] } }) });
  const decision = await provider.interpret({ text: "Muestra la 401", context, tools: [] });
  assert.equal(decision.kind, "action");
  assert.equal(mode, "fallback");
  const controller = new AbortController(); controller.abort();
  const failing = createRemoteProvider({ url: "/api/concierge", fetcher: async () => { throw Error("aborted"); } });
  await assert.rejects(failing.interpret({ text: "Muestra la 401", context, tools: [], signal: controller.signal }), /aborted/);
});

test("model plan selects, highlights and opens a plan through the real engine and adapter", async () => {
  let state = structuredClone(context);
  const narrated = [];
  const adapter = createSalesRoomAdapter({
    getContext: () => state,
    selectResidence: id => { state.navigation.selectedResidenceId = id; },
    setHighlight: h => { state.navigation.activeHighlight = h; },
    openFloorPlan: id => { state.navigation.experienceModal = { isOpen: true, activeType: "plan", targetId: id }; },
  });
  const engine = createConciergeEngine({ salesRoom: adapter });
  const valid = structuredClone(presentation); delete valid.steps[0].actions[1].label;
  await runPresentation(valid, engine, { speak: async text => {
    narrated.push(text);
    if (narrated.length === 1) {
      assert.equal(state.navigation.selectedResidenceId, "401");
      assert.equal(state.navigation.activeHighlight.targetId, "401");
      assert.equal(state.navigation.experienceModal.isOpen, false);
    } else assert.equal(state.navigation.experienceModal.activeType, "plan");
    return { completed: true, aborted: false };
  } }, new AbortController().signal);
  assert.equal(narrated.length, 2);
});

test("interrupt stops remaining model actions and narration", async () => {
  const controller = new AbortController();
  const actions = [];
  await runPresentation(presentation, { executeAction: async action => { actions.push(action); return { ok: true }; } },
    { speak: async () => { controller.abort(); return { completed: false, aborted: true }; } }, controller.signal);
  assert.equal(actions.length, 2);
  assert.ok(actions.every(action => action.type !== "open_floor_plan"));
});

test("failed visual action stops a plan without speaking its success narration", async () => {
  const spoken = [];
  await runPresentation(presentation, { executeAction: async () => ({ ok: false }), getContext: () => context },
    { speak: async text => { spoken.push(text); return { completed: true, aborted: false }; } }, new AbortController().signal);
  assert.equal(spoken.length, 1);
  assert.match(spoken[0], /No pude mostrar/);
});
