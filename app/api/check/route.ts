import { cachedExample } from "@/lib/check/example-cache";
import { toCheckResponse } from "@/lib/check/respond";
import type { CheckError, CheckResponse } from "@/lib/check/types";
import { parseCheckRequest } from "@/lib/check/validate";
import { extractMessage } from "@/lib/extract";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * POST /api/check
 * Body: JSON `{ text }` or multipart form data with `text` and/or `image` (max 4 MB).
 *
 * Phase 1: reads the message (regex pre-pass + Gemini) and returns its claims and
 * highlights. Checks, verdict and advice come in Phase 2/3.
 * The message is processed in memory only; never stored or logged (CLAUDE.md rule d).
 */
export async function POST(request: Request) {
  const parsed = await parseCheckRequest(request);
  if (!parsed.ok) {
    return Response.json({ error: parsed.error } satisfies CheckError, { status: parsed.status, headers: NO_STORE });
  }

  const { text, image } = parsed.input;
  if (text && !image) {
    const cached = cachedExample(text);
    if (cached) return Response.json(cached satisfies CheckResponse, { headers: NO_STORE });
  }

  try {
    const extraction = await extractMessage({
      text,
      image: image ? { data: Buffer.from(await image.arrayBuffer()).toString("base64"), mimeType: image.type } : undefined,
    });
    return Response.json(toCheckResponse(extraction) satisfies CheckResponse, { headers: NO_STORE });
  } catch {
    // extractMessage already degrades to regex-only; this is a last resort. Nothing about the message is logged.
    return Response.json({ error: "Something went wrong reading that message. Please try again." } satisfies CheckError, {
      status: 500,
      headers: NO_STORE,
    });
  }
}
