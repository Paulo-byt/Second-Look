import { timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { botDeps } from "@/lib/telegram/deps";
import { handleUpdate } from "@/lib/telegram/handler";
import type { TgUpdate } from "@/lib/telegram/types";

/** The check runs after the response (after() / waitUntil on Vercel), within this limit. */
export const maxDuration = 60;

/** Telegram updates are small; anything bigger isn't one. */
const MAX_BODY_BYTES = 256 * 1024;

function secretMatches(given: string | null, expected: string): boolean {
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * POST /api/telegram: the bot's webhook (set with npm run telegram:set-webhook).
 * Only Telegram knows the secret_token given to setWebhook; any request without it gets 401.
 * Answers 200 at once and checks the message after the response, so Telegram never retries
 * a slow update. Nothing about the message is stored or logged (rule d).
 */
export async function POST(request: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!secret || !token || !secretMatches(request.headers.get("x-telegram-bot-api-secret-token"), secret)) {
    return new Response("Unauthorized", { status: 401 });
  }
  if (Number(request.headers.get("content-length") ?? "0") > MAX_BODY_BYTES) {
    return new Response("Too large", { status: 413 });
  }

  let update: TgUpdate;
  try {
    update = (await request.json()) as TgUpdate;
  } catch {
    return new Response("ok"); // not an update; a 200 stops Telegram re-sending it
  }
  const deps = botDeps(token);
  after(() => handleUpdate(update, deps));
  return new Response("ok");
}
