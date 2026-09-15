import { handleConciergeRequest } from "@/lib/concierge/server/gateway";
export const dynamic = "force-dynamic";
export function POST(request: Request) {
  return handleConciergeRequest(request, {
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    OPENAI_MODEL: process.env.OPENAI_MODEL,
    CONCIERGE_ALLOWED_ORIGINS: process.env.CONCIERGE_ALLOWED_ORIGINS,
  });
}
export const OPTIONS = POST;
