import { cachedExample } from "@/lib/check/example-cache";
import { toCheckResponse } from "@/lib/check/respond";
import type { CheckError, CheckResponse } from "@/lib/check/types";
import { parseCheckRequest } from "@/lib/check/validate";
import { snapshotFor } from "@/lib/demo/snapshot";
import { extractMessage } from "@/lib/extract";
import { runChecks } from "@/lib/tools/checks";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * POST /api/check
 * Body: JSON `{ text }` or multipart form data with `text` and/or `image` (max 4 MB).
 *
 * Phase 2: reads the message (regex pre-pass + Gemini), then runs the verification tools on
 * what it found (links, numbers, USSD codes, sender, wording). The verdict and advice come in
 * Phase 3. The message is processed in memory only; never stored or logged (CLAUDE.md rule d).
 */
export async function POST(request: Request) {
  const parsed = await parseCheckRequest(request);
  if (!parsed.ok) {
    return Response.json({ error: parsed.error } satisfies CheckError, { status: parsed.status, headers: NO_STORE });
  }

  const { text, image } = parsed.input;
  try {
    // Built-in example chips reuse a stored reading (our own text); the checks always run live.
    const extraction =
      (text && !image ? cachedExample(text) : null) ??
      (await extractMessage({
        text,
        image: image ? { data: Buffer.from(await image.arrayBuffer()).toString("base64"), mimeType: image.type } : undefined,
      }));
    const evidence = await runChecks(extraction.claims, { snapshotFor });
    return Response.json(toCheckResponse(extraction, evidence) satisfies CheckResponse, { headers: NO_STORE });
  } catch {
    // Extraction and the tools already degrade on their own; this is a last resort. Nothing about the message is logged.
    return Response.json({ error: "Something went wrong reading that message. Please try again." } satisfies CheckError, {
      status: 500,
      headers: NO_STORE,
    });
  }
}
