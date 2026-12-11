import { MOCK_CHECK_RESPONSE } from "@/lib/check/mock";
import type { CheckError, CheckResponse } from "@/lib/check/types";
import { parseCheckRequest } from "@/lib/check/validate";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * POST /api/check
 * Body: JSON `{ text }` or multipart form data with `text` and/or `image` (max 5 MB).
 *
 * Phase 0: validates the input, then returns a fixed sample case (`mock: true`).
 * The message is processed in memory only; never stored or logged (CLAUDE.md rule d).
 */
export async function POST(request: Request) {
  const parsed = await parseCheckRequest(request);
  if (!parsed.ok) {
    return Response.json({ error: parsed.error } satisfies CheckError, {
      status: parsed.status,
      headers: NO_STORE,
    });
  }

  return Response.json(MOCK_CHECK_RESPONSE satisfies CheckResponse, { headers: NO_STORE });
}
