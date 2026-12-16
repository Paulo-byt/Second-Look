/**
 * npm run telegram:set-webhook -- https://your-site.example
 *
 * Points the PRODUCTION bot at <site>/api/telegram, with the secret token Telegram will send
 * in every request (X-Telegram-Bot-Api-Secret-Token) and only the updates the bot handles.
 *
 * The production token is read ONLY from TELEGRAM_LIVE_BOT_TOKEN, set for this one command and
 * never written to disk. It never falls back to TELEGRAM_BOT_TOKEN (the dev bot's, in .env.local),
 * and it refuses to run if any .env file defines TELEGRAM_LIVE_BOT_TOKEN.
 *
 *   PowerShell:
 *     $env:TELEGRAM_LIVE_BOT_TOKEN = "<production bot token>"
 *     npm run telegram:set-webhook -- https://<site>
 *     Remove-Item Env:TELEGRAM_LIVE_BOT_TOKEN
 *
 * It calls getMe and refuses unless the token is NEXT_PUBLIC_TELEGRAM_BOT_USERNAME's, so the dev
 * bot never gets a webhook (it long-polls). TELEGRAM_WEBHOOK_SECRET must be the value set on
 * Vercel. Afterwards it prints getWebhookInfo: url, pending updates, last error. Prints no secrets.
 */
import { existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const ENV_FILES = [".env", ".env.local", ".env.development", ".env.development.local", ".env.production", ".env.production.local"];

/** .env files (in `root`) that define TELEGRAM_LIVE_BOT_TOKEN. Reads key names only. */
export function envFilesWithLiveToken(root, files = ENV_FILES, read = (p) => (existsSync(p) ? readFileSync(p, "utf8") : null)) {
  return files.filter((f) => {
    const text = read(new URL(f, root));
    return text !== null && /^\s*(?:export\s+)?TELEGRAM_LIVE_BOT_TOKEN\s*=/m.test(text);
  });
}

/**
 * Sets the webhook. Returns 0 on success, 1 on refusal or failure. Every message goes to `log` /
 * `error`; the token never appears in them (Telegram's descriptions don't contain it either).
 */
export async function setWebhook({ env, argv, fetchImpl = fetch, log = console.info, error = console.error, envFilesWithToken = [] }) {
  const fail = (msg) => {
    error(`telegram:set-webhook: ${msg}`);
    return 1;
  };
  if (envFilesWithToken.length) {
    return fail(`TELEGRAM_LIVE_BOT_TOKEN is written in ${envFilesWithToken.join(", ")}. Remove it from the file and set it for this command only.`);
  }
  const token = env.TELEGRAM_LIVE_BOT_TOKEN?.trim();
  const secret = env.TELEGRAM_WEBHOOK_SECRET;
  const site = (argv.find((a) => a.startsWith("http")) ?? env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "");
  const expected = env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME?.replace(/^@/, "");

  if (!token) {
    return fail(
      'Set TELEGRAM_LIVE_BOT_TOKEN to the production bot\'s token for this command only, e.g. PowerShell: $env:TELEGRAM_LIVE_BOT_TOKEN = "<token>". (TELEGRAM_BOT_TOKEN is never used here.)',
    );
  }
  if (!/^\d+:[A-Za-z0-9_-]{30,}$/.test(token)) return fail("TELEGRAM_LIVE_BOT_TOKEN doesn't look like a bot token.");
  if (!secret || !/^[A-Za-z0-9_-]{16,256}$/.test(secret)) return fail("TELEGRAM_WEBHOOK_SECRET must be 16-256 characters: letters, digits, _ or -.");
  if (!/^https:\/\/[^/]+$/.test(site)) return fail("Give the production site URL, e.g. npm run telegram:set-webhook -- https://your-site.vercel.app");
  if (!expected) return fail("NEXT_PUBLIC_TELEGRAM_BOT_USERNAME is not set.");

  const call = async (method, params = {}) => {
    let data;
    try {
      const res = await fetchImpl(`https://api.telegram.org/bot${token}/${method}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
        signal: AbortSignal.timeout(15_000),
      });
      data = await res.json();
    } catch (e) {
      // Network errors can carry the request URL (with the token): print only the error's name.
      throw new Error(`${method} failed: ${e?.name ?? "network error"}`);
    }
    if (!data?.ok) throw new Error(`${method} failed: ${data?.error_code ?? "?"} ${data?.description ?? ""}`.trim());
    return data.result;
  };

  try {
    const me = await call("getMe");
    log(`Token belongs to @${me.username}.`);
    if (String(me.username).toLowerCase() !== expected.toLowerCase()) {
      return fail(`@${me.username} isn't the production bot @${expected} (NEXT_PUBLIC_TELEGRAM_BOT_USERNAME). Nothing changed.`);
    }
    await call("setWebhook", {
      url: `${site}/api/telegram`,
      secret_token: secret,
      allowed_updates: ["message", "callback_query"],
      drop_pending_updates: true,
      max_connections: 20,
    });
    const info = await call("getWebhookInfo");
    log(`Webhook set for @${me.username}.`);
    log(`  url: ${info.url || "(none)"}`);
    log(`  pending updates: ${info.pending_update_count ?? 0}`);
    const when = info.last_error_date ? ` (${new Date(info.last_error_date * 1000).toISOString()})` : "";
    log(`  last error: ${info.last_error_message ? `${info.last_error_message}${when}` : "none"}`);
    return 0;
  } catch (e) {
    return fail(e.message);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = new URL("../", import.meta.url);
  const code = await setWebhook({
    env: process.env,
    argv: process.argv.slice(2),
    envFilesWithToken: envFilesWithLiveToken(root),
  });
  process.exitCode = code;
}
