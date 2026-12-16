import { describe, expect, it } from "vitest";
import { envFilesWithLiveToken, setWebhook } from "../../scripts/telegram-set-webhook.mjs";

// Fake tokens only: the shape of a bot token, never a real one.
const LIVE = "1111111111:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const DEV = "2222222222:BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB";
const SECRET = "s".repeat(40);

function fakeTelegram(username: string, info: Record<string, unknown> = {}) {
  const calls: Array<{ method: string; token: string; body: Record<string, unknown> }> = [];
  const fetchImpl = async (url: string, init: { body: string }) => {
    const m = /\/bot([^/]+)\/(\w+)$/.exec(url)!;
    calls.push({ token: m[1], method: m[2], body: JSON.parse(init.body) });
    const result = m[2] === "getMe" ? { username } : m[2] === "getWebhookInfo" ? { url: "https://site.example/api/telegram", pending_update_count: 0, ...info } : true;
    return { json: async () => ({ ok: true, result }) };
  };
  return { calls, fetchImpl };
}

async function run(env: Record<string, string | undefined>, tg = fakeTelegram("Secondlook_checkBot"), extra: Record<string, unknown> = {}) {
  const out: string[] = [];
  const code = await setWebhook({
    env: { TELEGRAM_WEBHOOK_SECRET: SECRET, NEXT_PUBLIC_TELEGRAM_BOT_USERNAME: "Secondlook_checkBot", ...env },
    argv: ["https://site.example"],
    fetchImpl: tg.fetchImpl as unknown as typeof fetch,
    log: (s: string) => out.push(s),
    error: (s: string) => out.push(s),
    ...extra,
  });
  return { code, out: out.join("\n"), calls: tg.calls };
}

describe("telegram:set-webhook", () => {
  it("uses only TELEGRAM_LIVE_BOT_TOKEN, never TELEGRAM_BOT_TOKEN from .env.local", async () => {
    const r = await run({ TELEGRAM_BOT_TOKEN: DEV });
    expect(r.code).toBe(1);
    expect(r.calls).toHaveLength(0);
    expect(r.out).toMatch(/Set TELEGRAM_LIVE_BOT_TOKEN/);
    expect(r.out).not.toContain(DEV);
  });

  it("sets the webhook for the production bot, then prints url, pending updates and last error", async () => {
    const tg = fakeTelegram("Secondlook_checkBot", { pending_update_count: 2, last_error_message: "Wrong response from the webhook: 401 Unauthorized", last_error_date: 1_797_000_000 });
    const r = await run({ TELEGRAM_LIVE_BOT_TOKEN: LIVE, TELEGRAM_BOT_TOKEN: DEV }, tg);
    expect(r.code).toBe(0);
    expect(r.calls.map((c) => c.method)).toEqual(["getMe", "setWebhook", "getWebhookInfo"]);
    expect(r.calls.every((c) => c.token === LIVE)).toBe(true);
    expect(r.calls[1].body).toMatchObject({ url: "https://site.example/api/telegram", secret_token: SECRET, allowed_updates: ["message", "callback_query"] });
    expect(r.out).toContain("Token belongs to @Secondlook_checkBot.");
    expect(r.out).toContain("url: https://site.example/api/telegram");
    expect(r.out).toContain("pending updates: 2");
    expect(r.out).toMatch(/last error: Wrong response from the webhook: 401 Unauthorized \(2026-/);
    expect(r.out).not.toContain(LIVE);
    expect(r.out).not.toContain(SECRET);
  });

  it("prints the bot's username and refuses when it isn't NEXT_PUBLIC_TELEGRAM_BOT_USERNAME", async () => {
    const r = await run({ TELEGRAM_LIVE_BOT_TOKEN: DEV }, fakeTelegram("Secondlook_DevBot"));
    expect(r.code).toBe(1);
    expect(r.out).toContain("Token belongs to @Secondlook_DevBot.");
    expect(r.out).toMatch(/isn't the production bot @Secondlook_checkBot/);
    expect(r.calls.map((c) => c.method)).toEqual(["getMe"]);
  });

  it("refuses when an .env file holds TELEGRAM_LIVE_BOT_TOKEN (it must never be on disk)", async () => {
    const r = await run({ TELEGRAM_LIVE_BOT_TOKEN: LIVE }, undefined, { envFilesWithToken: [".env.local"] });
    expect(r.code).toBe(1);
    expect(r.calls).toHaveLength(0);
    expect(r.out).toMatch(/written in \.env\.local/);
    const files: Record<string, string> = { ".env.local": `GEMINI_API_KEY=x\nTELEGRAM_LIVE_BOT_TOKEN=${LIVE}\n`, ".env": "TELEGRAM_BOT_TOKEN=y\n" };
    const read = (u: URL) => files[u.pathname.split("/").pop()!] ?? null;
    expect(envFilesWithLiveToken(new URL("file:///repo/"), [".env", ".env.local", ".env.production"], read)).toEqual([".env.local"]);
  });

  it("network errors never print the request URL (it contains the token)", async () => {
    const fetchImpl = async (url: string) => {
      throw new TypeError(`fetch failed for ${url}`);
    };
    const r = await run({ TELEGRAM_LIVE_BOT_TOKEN: LIVE }, { calls: [], fetchImpl } as unknown as ReturnType<typeof fakeTelegram>);
    expect(r.code).toBe(1);
    expect(r.out).toContain("getMe failed: TypeError");
    expect(r.out).not.toContain(LIVE);
  });

  it("the npm scripts force IPv4 first (Telegram over IPv6 hangs on this network)", async () => {
    const { readFileSync } = await import("node:fs");
    const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
    expect(pkg.scripts["bot:dev"]).toMatch(/^node --dns-result-order=ipv4first /);
    expect(pkg.scripts["telegram:set-webhook"]).toMatch(/^node --dns-result-order=ipv4first /);
  });
});
