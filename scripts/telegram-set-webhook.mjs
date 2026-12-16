/**
 * npm run telegram:set-webhook -- https://your-site.example
 *
 * Points the PRODUCTION bot at <site>/api/telegram, with the secret token Telegram will send
 * in every request (X-Telegram-Bot-Api-Secret-Token) and only the updates the bot handles.
 * The token and secret come from the environment, which wins over .env.local, so run it with
 * the production values (the same ones set on Vercel):
 *
 *   PowerShell: $env:TELEGRAM_BOT_TOKEN = "<production bot token>"; npm run telegram:set-webhook -- https://<site>
 *
 * Refuses a token that isn't NEXT_PUBLIC_TELEGRAM_BOT_USERNAME's, so the dev bot never gets a
 * webhook (it long-polls). Prints no secrets.
 */
const token = process.env.TELEGRAM_BOT_TOKEN;
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
const site = (process.argv.slice(2).find((a) => a.startsWith("http")) ?? process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "");
const expected = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME?.replace(/^@/, "");

function fail(msg) {
  console.error(`telegram:set-webhook: ${msg}`);
  process.exit(1);
}

if (!token) fail("TELEGRAM_BOT_TOKEN is not set.");
if (!secret || !/^[A-Za-z0-9_-]{16,256}$/.test(secret)) fail("TELEGRAM_WEBHOOK_SECRET must be 16-256 characters: letters, digits, _ or -.");
if (!/^https:\/\/[^/]+$/.test(site)) fail("Give the production site URL, e.g. npm run telegram:set-webhook -- https://your-site.vercel.app");
if (!expected) fail("NEXT_PUBLIC_TELEGRAM_BOT_USERNAME is not set.");

async function call(method, params = {}) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
    signal: AbortSignal.timeout(15_000),
  });
  const data = await res.json();
  if (!data.ok) fail(`${method} failed: ${data.error_code} ${data.description}`);
  return data.result;
}

const me = await call("getMe");
if (me.username.toLowerCase() !== expected.toLowerCase()) {
  fail(`This token belongs to @${me.username}, not the production bot @${expected}. Set TELEGRAM_BOT_TOKEN to the production token for this command.`);
}

await call("setWebhook", {
  url: `${site}/api/telegram`,
  secret_token: secret,
  allowed_updates: ["message", "callback_query"],
  drop_pending_updates: true,
  max_connections: 20,
});
const info = await call("getWebhookInfo");
console.info(`Webhook for @${me.username}: ${info.url}`);
console.info(`Pending updates: ${info.pending_update_count}${info.last_error_message ? ` · last error: ${info.last_error_message}` : ""}`);
