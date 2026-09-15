import type { ConciergeProvider } from "../contracts";
import { DecisionSchema } from "./decision-schema";
import { localParserProvider } from "./local-parser";

export type ProviderMode = "connecting" | "openai" | "local_rules" | "fallback";
export function createRemoteProvider(options: {
  url?: string;
  fetcher?: typeof fetch;
  onMode?: (mode: ProviderMode) => void;
  getHistory?: () => readonly { author: "visitor" | "concierge"; text: string }[];
} = {}): ConciergeProvider {
  return {
    id: "openai-gateway",
    async interpret(input) {
      const url = options.url ?? (import.meta.env.VITE_CONCIERGE_API_URL?.trim()
        || (import.meta.env.VITE_STATIC_HOSTING === "github-pages" ? "" : "/api/concierge"));
      if (!url) {
        options.onMode?.("local_rules");
        return localParserProvider.interpret(input);
      }
      const controller = new AbortController();
      const abort = () => controller.abort();
      input.signal?.addEventListener("abort", abort, { once: true });
      if (input.signal?.aborted) controller.abort();
      const timer = setTimeout(abort, 35_000);
      options.onMode?.("connecting");
      try {
        if (!url.startsWith("/") && new URL(url).protocol !== "https:") throw new Error("HTTPS required");
        const response = await (options.fetcher ?? fetch)(url, {
          method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
          body: JSON.stringify({ message: input.text, context: input.context, history: (options.getHistory?.() ?? []).slice(-12).map(item => ({ ...item, text: item.text.slice(0, 4000) })) }),
        });
        if (!response.ok) throw new Error("Gateway unavailable");
        const payload = await response.json() as { decision?: unknown; providerMode?: unknown };
        const decision = DecisionSchema.parse(payload.decision);
        options.onMode?.(payload.providerMode === "openai" ? "openai" : "local_rules");
        return decision;
      } catch {
        if (input.signal?.aborted) throw new Error("Turn aborted");
        options.onMode?.("fallback");
        return localParserProvider.interpret(input);
      } finally {
        clearTimeout(timer);
        input.signal?.removeEventListener("abort", abort);
      }
    },
  };
}
