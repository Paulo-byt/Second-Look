/**
 * The long-polling loop for npm run bot:dev (see scripts/bot-dev.mjs). Logs update ids and
 * kinds only, never message content (rule d).
 */
import type { TgUpdate } from "@/lib/telegram/types";
import { botDeps } from "@/lib/telegram/deps";
import { handleUpdate } from "@/lib/telegram/handler";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function kindOf(u: TgUpdate): string {
  if (u.callback_query) return "button";
  const m = u.message;
  if (!m) return "other";
  if (m.chat.type !== "private") return `${m.chat.type} chat (ignored)`;
  const kind = m.photo ? "photo" : m.document ? "file" : m.text?.startsWith("/") ? "command" : m.text ? "text" : "other";
  return m.forward_origin ? `forwarded ${kind}` : kind;
}

export async function main() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("Set TELEGRAM_BOT_TOKEN (the dev bot's token) in .env.local.");
  const deps = botDeps(token);
  const { api } = deps;

  const me = await api.call<{ username: string }>("getMe");
  const prod = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME?.replace(/^@/, "");
  if (prod && me.username.toLowerCase() === prod.toLowerCase()) {
    throw new Error(`This token is the production bot's (@${me.username}). bot:dev only runs the dev bot, so production keeps its webhook.`);
  }
  const hook = await api.call<{ url: string }>("getWebhookInfo");
  if (hook.url) throw new Error(`@${me.username} has a webhook set, so it can't long-poll. The dev bot should never have one.`);

  console.info(`bot:dev: @${me.username} is listening (long polling). Message it on Telegram. Ctrl+C to stop.`);
  let offset = 0;
  for (;;) {
    let updates: TgUpdate[];
    try {
      updates = await api.call<TgUpdate[]>("getUpdates", { offset, timeout: 25, allowed_updates: ["message", "callback_query"] }, { timeoutMs: 35_000 });
    } catch (err) {
      console.warn(`bot:dev: ${(err as Error).message}; retrying in 3 s`);
      await sleep(3000);
      continue;
    }
    for (const u of updates) {
      offset = u.update_id + 1;
      console.info(`bot:dev: update ${u.update_id}: ${kindOf(u)}`);
      const t0 = Date.now();
      void handleUpdate(u, deps).then(() => console.info(`bot:dev: update ${u.update_id} done in ${((Date.now() - t0) / 1000).toFixed(1)} s`));
    }
  }
}
