import { defaultCheckDeps, runCheck } from "@/lib/agent";
import { cachedExample } from "@/lib/check/example-cache";
import { replayEvents, replaySchedule } from "@/lib/check/replay";
import type { CheckError, CheckEvent } from "@/lib/check/types";
import { webLimiter } from "@/lib/check/rate";
import { parseCheckRequest } from "@/lib/check/validate";
import { snapshotFor } from "@/lib/demo/snapshot";
import { CHECK_LIMIT, clientIp, waitText } from "@/lib/rate-limit";

/**
 * Vercel Hobby allows up to 300 s with Fluid compute; the check caps itself at ~30 s
 * (lib/agent BUDGETS), so 60 s leaves headroom without letting a stuck request run long.
 */
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" };
const FAILED = "Something went wrong checking that message. Please try again.";

/**
 * POST /api/check
 * Body: JSON `{ text }` or multipart form data with `text` and/or `image` (max 4 MB).
 *
 * Invalid input: JSON `{ error }` with a 4xx status. Otherwise a stream of NDJSON CheckEvents
 * (lib/check/types.ts): reading -> planning (the agent's checklist) -> each check as it lands ->
 * verdict -> result. Built-in example chips replay a stored result with the same events.
 * The message is processed in memory only; never stored or logged (CLAUDE.md rule d).
 */
export async function POST(request: Request) {
  const parsed = await parseCheckRequest(request);
  if (!parsed.ok) {
    return Response.json({ error: parsed.error } satisfies CheckError, { status: parsed.status, headers: NO_STORE });
  }

  const { text, image } = parsed.input;
  const cached = text && !image ? cachedExample(text) : null;

  // Live checks spend the shared free AI quota: a few per person per 10 minutes.
  if (!cached) {
    const take = webLimiter().take(`ip:${clientIp(request.headers)}`);
    if (!take.ok) {
      const retryAfterSec = Math.ceil(take.retryAfterMs / 1000);
      const body: CheckError = {
        error: `You've run ${CHECK_LIMIT.limit} checks in the last ${CHECK_LIMIT.windowMs / 60_000} minutes. You can check another in ${waitText(take.retryAfterMs)}.`,
        code: "rate_limited",
        retryAfterSec,
      };
      return Response.json(body, { status: 429, headers: { ...NO_STORE, "Retry-After": String(retryAfterSec) } });
    }
  }
  const imagePart = image ? { data: Buffer.from(await image.arrayBuffer()).toString("base64"), mimeType: image.type } : undefined;
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const send = (event: CheckEvent) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
        } catch {
          open = false; // the client went away
        }
      };
      try {
        if (cached) {
          const events = replayEvents(cached);
          const delays = replaySchedule(events);
          for (const [i, event] of events.entries()) {
            if (delays[i]) await new Promise((r) => setTimeout(r, delays[i]));
            send(event);
          }
        } else {
          await runCheck({ text, image: imagePart }, defaultCheckDeps(snapshotFor), { emit: send });
        }
      } catch {
        // Every step already degrades on its own; this is a last resort. Nothing about the message is logged.
        send({ type: "error", error: FAILED });
      }
      if (open) controller.close();
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "X-Accel-Buffering": "no", ...NO_STORE },
  });
}
