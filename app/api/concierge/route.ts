import { handleConciergeRequest } from "@/lib/concierge/server/gateway";
export const dynamic = "force-dynamic";
export function POST(request: Request) {
  return handleConciergeRequest(request, {
    CONCIERGE_OPENAI_ENABLED: process.env.CONCIERGE_OPENAI_ENABLED,
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    OPENAI_MODEL: process.env.OPENAI_MODEL,
    OPENAI_BASE_URL: process.env.OPENAI_BASE_URL,
    CONCIERGE_ALLOWED_ORIGINS: process.env.CONCIERGE_ALLOWED_ORIGINS,
  });
}
export const OPTIONS = POST;
