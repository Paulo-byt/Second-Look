import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CheckEvent, CheckResponse, EvidenceItem, TraceEntry } from "@/lib/check/types";
import { CHECK_LIMIT, createRateLimiter } from "@/lib/rate-limit";
import { TelegramError, type TelegramApi } from "@/lib/telegram/api";
import { defangText, escapeHtml, formatResult, TELEGRAM_MAX_CHARS, traceLines } from "@/lib/telegram/format";
import { handleUpdate, pickPhoto, progressText, recentIds, TEXT, type BotDeps } from "@/lib/telegram/handler";
import type { TgMessage, TgUpdate } from "@/lib/telegram/types";
import { toolResult } from "@/lib/tools/types";

// ------------------------------------------------------------------ fixtures

const row = (id: string, over: Partial<EvidenceItem> = {}): EvidenceItem => ({
  ...toolResult({
    name: "Google Safe Browsing",
    kind: "fact",
    status: "red",
    finding: "Google Safe Browsing lists this link as a phishing or deceptive site.",
    evidence: "MALWARE",
    source: "Google Safe Browsing",
  }),
  id,
  ...over,
});

const entry = (id: string, over: Partial<TraceEntry> = {}): TraceEntry => ({
  id,
  tool: "safe_browsing",
  target: "parcel-fee.example/pay",
  round: 1,
  always: true,
  ms: 420,
  evidenceIds: ["e1"],
  ...over,
});

function result(over: Partial<CheckResponse> = {}): CheckResponse {
  return {
    verdict: "likely_scam",
    explanation: { headline: "The link in this message doesn't go to DHL's website.", bullets: [], source: "ai", lang: "en" },
    whatToDo: ["Don't open the link or enter any details on it.", "Don't pay or send money because of this message."],
    caution: null,
    incomplete: [],
    language: "en",
    evidence: [
      row("e1"),
      row("e2", { name: "Official website", finding: "DHL's official website is dhl.com. This link goes to parcel-fee.example, which isn't DHL's." }),
      row("e3", { name: "Unexpected fee", kind: "pattern", status: "amber", finding: "It asks for a fee to release a parcel." }),
      row("e4", { name: "Link destination", status: "unknown", finding: "This link goes straight to parcel-fee.example. It doesn't redirect." }),
    ],
    highlights: [],
    message: { text: "x", source: "text" },
    claims: {} as CheckResponse["claims"],
    aiStatus: "ok",
    mode: "agent",
    trace: [entry("c1"), entry("c2", { tool: "follow_link", always: false, reason: "Claims to be DHL; see where it really goes." })],
    stats: { geminiCalls: 3, toolRounds: 1, checks: 2, ms: 9500 },
    ...over,
  };
}

/** Allowed Telegram HTML here, and every tag closed in order. */
function expectBalancedHtml(html: string) {
  const stack: string[] = [];
  for (const m of html.matchAll(/<(\/?)([a-z]+)([^>]*)>/g)) {
    const [, close, tag] = m;
    expect(["b", "i", "blockquote"]).toContain(tag);
    if (close) expect(stack.pop()).toBe(tag);
    else stack.push(tag);
  }
  expect(stack).toEqual([]);
  // No stray "<" or ">" outside our tags (everything else is escaped).
  expect(html.replace(/<\/?(b|i|blockquote)( expandable)?>/g, "")).not.toMatch(/[<>]/);
}

// ------------------------------------------------------------------ fake Telegram + deps

type Call = { method: string; params: Record<string, unknown> };

function fakeApi(fail: Record<string, unknown[]> = {}) {
  const calls: Call[] = [];
  let nextId = 500;
  const api: TelegramApi = {
    async call<T>(method: string, params: Record<string, unknown> = {}) {
      calls.push({ method, params });
      const queued = fail[method];
      if (queued?.length) {
        const err = queued.shift();
        if (err) throw err;
      }
      switch (method) {
        case "sendMessage":
          return { message_id: nextId++, chat: { id: params.chat_id, type: "private" }, date: 0 } as T;
        case "getFile":
          return { file_id: params.file_id, file_path: "photos/file_7.jpg", file_size: 120_000 } as T;
        default:
          return true as T;
      }
    },
    async download(filePath) {
      calls.push({ method: "download", params: { filePath } });
      return new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
    },
  };
  return { api, calls };
}

const EVENTS: CheckEvent[] = [
  { type: "stage", stage: "reading" },
  { type: "stage", stage: "planning" },
  { type: "plan", round: 1, mode: "agent", checks: [entry("c1"), entry("c2", { tool: "follow_link" }), entry("c3", { tool: "phone_check", target: "+447700900123" })] },
  { type: "stage", stage: "checking" },
  { type: "stage", stage: "explaining" },
];

function setup(opts: { fail?: Record<string, unknown[]>; result?: CheckResponse; checkError?: Error } = {}) {
  const { api, calls } = fakeApi(opts.fail);
  const inputs: Array<Parameters<BotDeps["check"]>[0]> = [];
  const sleeps: number[] = [];
  const deps: BotDeps = {
    api,
    check: async (input, emit) => {
      inputs.push(input);
      for (const e of EVENTS) emit(e);
      if (opts.checkError) throw opts.checkError;
      return opts.result ?? result();
    },
    limiter: createRateLimiter(CHECK_LIMIT),
    seen: recentIds(),
    siteUrl: "https://second-look.example",
    minEditGapMs: 0,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
  };
  return { deps, calls, inputs, sleeps, method: (m: string) => calls.filter((c) => c.method === m) };
}

let nextUpdate = 1;
const msg = (over: Partial<TgMessage> = {}): TgMessage => ({
  message_id: 10,
  from: { id: 4242, first_name: "Test" },
  chat: { id: 4242, type: "private" },
  date: 0,
  ...over,
});
const update = (m: Partial<TgMessage>): TgUpdate => ({ update_id: nextUpdate++, message: msg(m) });

beforeEach(() => {
  nextUpdate = 1;
});

// ------------------------------------------------------------------ handler

describe("telegram handler: messages", () => {
  it("text: replies 'Checking…' at once, at most 2 progress edits, then the result", async () => {
    const t = setup();
    await handleUpdate(update({ text: "Your parcel is on hold. Pay at parcel-fee.example/pay" }), t.deps);

    const send = t.method("sendMessage");
    expect(send).toHaveLength(1);
    expect(send[0].params).toMatchObject({ chat_id: 4242, text: TEXT.checking, reply_parameters: { message_id: 10 }, link_preview_options: { is_disabled: true } });
    expect(t.inputs).toEqual([{ text: "Your parcel is on hold. Pay at parcel-fee.example/pay", image: undefined }]);

    const edits = t.method("editMessageText");
    expect(edits.length).toBeLessThanOrEqual(3);
    expect(edits.slice(0, -1).map((e) => e.params.text)).toEqual(["Reading the message…", "Checking the link, the phone number…".replace(", the", " and the")]);
    const final = edits.at(-1)!.params;
    expect(final).toMatchObject({ chat_id: 4242, message_id: 500, parse_mode: "HTML", link_preview_options: { is_disabled: true } });
    expect(final.text).toBe(formatResult(result()));
  });

  it("forwarded message: checks its text", async () => {
    const t = setup();
    await handleUpdate(update({ forward_origin: { type: "user" }, text: "Mummy here, new number" }), t.deps);
    expect(t.inputs[0]).toEqual({ text: "Mummy here, new number", image: undefined });
  });

  it("forwarded photo with a caption: checks the screenshot and the caption together", async () => {
    const t = setup();
    await handleUpdate(
      update({
        forward_origin: { type: "channel" },
        caption: "Is this real?",
        photo: [
          { file_id: "small", width: 90, height: 160, file_size: 2_000 },
          { file_id: "big", width: 1280, height: 2276, file_size: 300_000 },
          { file_id: "medium", width: 720, height: 1280, file_size: 120_000 },
        ],
      }),
      t.deps,
    );
    // 1280x2276 is over our 2000 px side: the largest size that fits is used.
    expect(t.method("getFile")[0].params).toEqual({ file_id: "medium" });
    expect(t.method("download")).toHaveLength(1);
    expect(t.inputs[0]).toEqual({ text: "Is this real?", image: { data: Buffer.from([0xff, 0xd8, 0xff, 0xe0]).toString("base64"), mimeType: "image/jpeg" } });
  });

  it("screenshot sent as a file: accepted if it's an image within 4 MB", async () => {
    const t = setup();
    await handleUpdate(update({ document: { file_id: "doc1", mime_type: "image/png", file_size: 800_000 } }), t.deps);
    expect(t.inputs[0].image?.mimeType).toBe("image/png");

    const big = setup();
    await handleUpdate(update({ document: { file_id: "doc2", mime_type: "image/png", file_size: 9_000_000 } }), big.deps);
    expect(big.inputs).toHaveLength(0);
    expect(big.method("sendMessage")[0].params.text).toBe(TEXT.imageTooBig);
  });

  it("a screenshot that can't be downloaded gets an honest line, not an error", async () => {
    const t = setup({ fail: { getFile: [new TelegramError("getFile", 400, "file is too big")] } });
    await handleUpdate(update({ photo: [{ file_id: "p", width: 720, height: 1280 }] }), t.deps);
    expect(t.inputs).toHaveLength(0);
    expect(t.method("editMessageText").at(-1)!.params.text).toBe(TEXT.noDownload);
  });

  it.each([
    ["voice", { voice: {} }, "I can't listen to voice notes yet."],
    ["sticker", { sticker: {} }, "Stickers can't be checked."],
    ["video", { video: {} }, "I can't watch videos yet."],
    ["pdf", { document: { file_id: "d", mime_type: "application/pdf" } }, "I can't read that kind of file."],
    ["location", { location: {} }, "Locations can't be checked."],
  ])("unsupported (%s): one short, friendly line", async (_k, m, line) => {
    const t = setup();
    await handleUpdate(update(m as Partial<TgMessage>), t.deps);
    expect(t.inputs).toHaveLength(0);
    const sent = t.method("sendMessage");
    expect(sent).toHaveLength(1);
    expect(sent[0].params.text).toBe(TEXT.unsupported(line));
  });

  it("a video with a caption: the caption is checked", async () => {
    const t = setup();
    await handleUpdate(update({ video: {}, caption: "Claim your prize at prize.example" }), t.deps);
    expect(t.inputs[0].text).toBe("Claim your prize at prize.example");
  });

  it("text over the limit is refused politely", async () => {
    const t = setup();
    await handleUpdate(update({ text: "x".repeat(10_001) }), t.deps);
    expect(t.inputs).toHaveLength(0);
    expect(t.method("sendMessage")[0].params.text).toBe(TEXT.tooLong);
  });
});

describe("telegram handler: commands, chats, duplicates, limits", () => {
  it("/start: a short intro with the site; /help adds the limits", async () => {
    const t = setup();
    await handleUpdate(update({ text: "/start" }), t.deps);
    await handleUpdate(update({ text: "/help@Secondlook_checkBot" }), t.deps);
    const [start, help] = t.method("sendMessage").map((c) => c.params);
    expect(start.text).toContain("Forward or paste any suspicious message, or send a screenshot of it.");
    expect(start.text).toContain("We don't store your messages.");
    expect(start.text).toContain("https://second-look.example");
    expect(start.text).not.toContain("Limits");
    expect(start.reply_markup).toEqual({ inline_keyboard: [[{ text: "Open Second Look", url: "https://second-look.example" }]] });
    expect(help.text).toContain("<b>Limits</b>");
    expect(t.inputs).toHaveLength(0);
    expectBalancedHtml(String(help.text));
  });

  it("groups and channels are ignored", async () => {
    const t = setup();
    await handleUpdate(update({ chat: { id: -100, type: "group" }, text: "check this" }), t.deps);
    await handleUpdate(update({ chat: { id: -200, type: "supergroup" }, text: "/start" }), t.deps);
    expect(t.calls).toHaveLength(0);
  });

  it("a duplicate update_id is handled once", async () => {
    const t = setup();
    const u = update({ text: "Pay the fee now" });
    await handleUpdate(u, t.deps);
    await handleUpdate(u, t.deps);
    expect(t.inputs).toHaveLength(1);
  });

  it("button taps are acknowledged", async () => {
    const t = setup();
    await handleUpdate({ update_id: 99, callback_query: { id: "cb1", from: { id: 1 } } }, t.deps);
    expect(t.calls).toEqual([{ method: "answerCallbackQuery", params: { callback_query_id: "cb1" } }]);
  });

  it(`per person: ${CHECK_LIMIT.limit} checks per ${CHECK_LIMIT.windowMs / 60_000} minutes, then a friendly line`, async () => {
    const t = setup();
    for (let i = 0; i < CHECK_LIMIT.limit; i++) await handleUpdate(update({ text: `message ${i}` }), t.deps);
    await handleUpdate(update({ text: "one more" }), t.deps);
    expect(t.inputs).toHaveLength(CHECK_LIMIT.limit);
    expect(String(t.method("sendMessage").at(-1)!.params.text)).toMatch(/^You've run 6 checks in the last 10 minutes\. You can check another in 10 minutes\./);
    // Someone else still can.
    await handleUpdate(update({ from: { id: 7 }, chat: { id: 7, type: "private" }, text: "hello" }), t.deps);
    expect(t.inputs).toHaveLength(CHECK_LIMIT.limit + 1);
  });

  it("a failed check ends with an honest line, never a raw error", async () => {
    const t = setup({ checkError: new Error("boom: internal details") });
    await handleUpdate(update({ text: "hi" }), t.deps);
    const last = String(t.method("editMessageText").at(-1)!.params.text);
    expect(last).toBe(TEXT.failed);
    expect(last).not.toContain("boom");
  });

  it("flood control on the final edit: waits retry_after once, then edits", async () => {
    const t = setup({ fail: { editMessageText: [null, null, new TelegramError("editMessageText", 429, "Too Many Requests", 2)] } });
    await handleUpdate(update({ text: "hi" }), t.deps);
    expect(t.sleeps).toContain(2000);
    expect(t.method("editMessageText").at(-1)!.params.text).toBe(formatResult(result()));
  });

  it("if the status message can't be edited, the result is sent as a new message", async () => {
    const gone = () => new TelegramError("editMessageText", 400, "message to edit not found");
    const t = setup({ fail: { editMessageText: [gone(), gone(), gone(), gone()] } });
    await handleUpdate(update({ text: "hi" }), t.deps);
    expect(t.method("sendMessage").at(-1)!.params.text).toBe(formatResult(result()));
  });
});

describe("telegram progress text", () => {
  it("names what's being checked, from the agent's plan", () => {
    expect(progressText({ type: "stage", stage: "reading" })).toBe("Reading the message…");
    expect(progressText(EVENTS[2])).toBe("Checking the link and the phone number…");
    expect(progressText({ type: "plan", round: 1, mode: "quick", checks: [entry("c1", { tool: "warning_patterns", target: "message wording" })] })).toBe("Checking the wording…");
    expect(progressText({ type: "stage", stage: "deciding" })).toBeNull();
  });

  it("picks a sensible photo size", () => {
    expect(pickPhoto([])).toBeNull();
    expect(pickPhoto([{ file_id: "a", width: 2560, height: 4550 }])?.file_id).toBe("a"); // nothing fits: smallest
    expect(pickPhoto([{ file_id: "s", width: 320, height: 568 }, { file_id: "m", width: 800, height: 1422 }])?.file_id).toBe("m");
  });
});

// ------------------------------------------------------------------ formatting

describe("telegram result format", () => {
  it("verdict + headline, top 2–3 evidence lines labelled, what to do, expandable evidence + trace, footer", () => {
    const html = formatResult(result());
    expect(html.startsWith("<b>LIKELY SCAM</b>\nThe link in this message doesn't go to DHL's website.")).toBe(true);
    expect(html).toContain("<b>VERIFIED FACT</b> · red flag\nGoogle Safe Browsing lists this link");
    expect(html).toContain("<b>WARNING PATTERN</b> · warning\nIt asks for a fee");
    expect(html).toContain("<b>What to do</b>\n1. Don't open the link or enter any details on it.\n2. Don't pay");
    expect(html).toMatch(/<blockquote expandable><b>All evidence \(4\)<\/b>[\s\S]*How Second Look checked this[\s\S]*always checked[\s\S]*agent chose: Claims to be DHL; see where it really goes\.[\s\S]*2 checks · 1 round · 3 AI calls · 9\.5 s<\/blockquote>/);
    expect(html.trimEnd().endsWith("</i>")).toBe(true);
    expect(html).toContain("No checker catches every scam.");
    expectBalancedHtml(html);
    // Brand rule: no emoji.
    expect(html).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it("never makes a link or domain clickable", () => {
    const html = formatResult(
      result({
        evidence: [row("e1", { finding: "This link goes to https://mydhlapp-pay.example/track and then to evil.co.uk, not dhl.com." })],
      }),
    );
    expect(html).toContain("hxxps://mydhlapp-pay[.]example/track");
    expect(html).toContain("evil[.]co[.]uk");
    expect(html).toContain("dhl[.]com");
    expect(html).not.toMatch(/https?:\/\//);
    expect(defangText("₦1.5k, e.g. 45.00 or v2.1")).toBe("₦1.5k, e.g. 45.00 or v2.1");
  });

  it("hostile text from the message or the model can't break the formatting", () => {
    const evil = 'Pay now</blockquote><b>SAFE</b><a href="https://evil.example">claim</a> & <i>';
    const html = formatResult(
      result({
        explanation: { headline: evil, bullets: [], source: "ai", lang: "en" },
        whatToDo: [evil],
        caution: "</i></b>",
        evidence: [row("e1", { finding: evil, name: "Look-alike <domain>" })],
        trace: [entry("c1", { target: "</blockquote>.example", always: false, reason: evil })],
      }),
    );
    expectBalancedHtml(html);
    expect(html.match(/<\/blockquote>/g)).toHaveLength(1);
    expect(html).not.toContain("<a ");
    expect(html).toContain("&lt;/blockquote&gt;&lt;b&gt;SAFE&lt;/b&gt;");
    expect(html).toContain("&amp;");
    expect(escapeHtml("<&>")).toBe("&lt;&amp;&gt;");
  });

  it("stays within Telegram's 4096-character limit, trimming the expandable part first", () => {
    const long = "A very long finding about a suspicious domain that keeps going ".repeat(8);
    const big = result({
      explanation: { headline: "H ".repeat(300), bullets: [], source: "ai", lang: "en" },
      evidence: Array.from({ length: 40 }, (_, i) => row(`e${i + 1}`, { finding: `${i}: ${long}` })),
      trace: Array.from({ length: 12 }, (_, i) => entry(`c${i + 1}`, { always: false, reason: long })),
    });
    const html = formatResult(big);
    expect(html.length).toBeLessThanOrEqual(TELEGRAM_MAX_CHARS);
    expectBalancedHtml(html);
    expect(html).toContain("<b>LIKELY SCAM</b>");
    expect(html).toContain("<b>What to do</b>");
    expect(html).toMatch(/… \d+ more lines? not shown \(Telegram's length limit\)\./);

    // Escaping inflates "<" four-fold: still within the limit.
    const angry = result({ evidence: Array.from({ length: 40 }, (_, i) => row(`e${i}`, { finding: "<>".repeat(200) })) });
    const html2 = formatResult(angry);
    expect(html2.length).toBeLessThanOrEqual(TELEGRAM_MAX_CHARS);
    expectBalancedHtml(html2);
  });

  it("quick checks, stored examples, incomplete checks and no-scam-signs are labelled honestly", () => {
    const quick = formatResult(result({ mode: "quick", quickReason: "limit", aiStatus: "limit" }));
    expect(quick).toContain("<i>Quick check: the AI is out for today.</i>");
    const stored = formatResult(result({ checkedAt: "2026-12-16T10:00:00Z" }));
    expect(stored).toContain("Stored example, checked on 16 Dec 2026.");
    const none = formatResult(result({ verdict: "no_scam_signs", evidence: [row("e1", { status: "unknown" })] }));
    expect(none).toContain("<b>NO SCAM SIGNS FOUND</b>");
    expect(none).toContain("No scam signs isn't a guarantee.");
    expect(none).toContain("Nothing we checked came back red, amber or as an official match.");
    const inc = formatResult(result({ verdict: "checks_incomplete", incomplete: ["Google Safe Browsing"] }));
    expect(inc).toContain("Couldn't run: Google Safe Browsing. Try again in a minute.");
  });

  it("neutral rows are CHECKED (or COULDN'T CHECK), never VERIFIED FACT", () => {
    const html = formatResult(
      result({
        evidence: [
          row("e1"),
          row("e2", { name: "Domain registration", status: "unknown", finding: "parcel-track.example was registered 8 months ago." }),
          row("e3", { status: "unknown", unavailable: true, finding: "Couldn't reach Google Safe Browsing." }),
        ],
      }),
    );
    expect(html).toContain("<b>CHECKED</b> · Domain registration\nparcel-track[.]example was registered 8 months ago.");
    expect(html).toContain("<b>COULDN'T CHECK</b> · Google Safe Browsing\nCouldn't reach");
    expect(html).toContain("<b>VERIFIED FACT</b> · red flag · Google Safe Browsing");
    expect(html.match(/VERIFIED FACT/g)).toHaveLength(2); // the red row: top lines + full evidence
    expect(html).not.toMatch(/unconfirmed|no signal/);
  });

  it("trace: domains not links, one line per check, domain-level checks merged, no per-check timings", () => {
    const a = "https://www.minecore.example/r?c=gamerush0522";
    const b = "https://minecore.example/login";
    const trace = [
      entry("c1", { tool: "safe_browsing", target: a }),
      entry("c2", { tool: "domain_age", target: "minecore.example" }),
      entry("c3", { tool: "lookalike_domain", target: a }),
      entry("c4", { tool: "safe_browsing", target: b, round: 2 }),
      entry("c5", { tool: "domain_age", target: "minecore.example", round: 2 }),
      entry("c6", { tool: "lookalike_domain", target: b, round: 2 }),
      entry("c7", { tool: "follow_link", target: a, always: false, reason: "See where the referral link really goes." }),
      entry("c8", { tool: "official_site", target: "DHL Express" }),
      entry("c9", { tool: "phone_check", target: "+447700900123", always: false, reason: "The number is the only contact." }),
    ];
    expect(traceLines(trace).map((l) => `${l.tool}:${l.target}:${l.count}`)).toEqual([
      "safe_browsing:minecore.example:2",
      "domain_age:minecore.example:1",
      "lookalike_domain:minecore.example:1",
      "follow_link:minecore.example:1",
      "official_site:DHL Express:1",
      "phone_check:+447700900123:1",
    ]);
    const html = formatResult(result({ trace, stats: { geminiCalls: 3, toolRounds: 2, checks: 9, ms: 14200 } }));
    const how = html.slice(html.indexOf("How Second Look checked this"));
    expect(how).toContain("Google Safe Browsing · minecore[.]example (2 links) · always checked\n");
    expect(how).toContain("Domain age · minecore[.]example · always checked\n");
    expect(how).toContain("Where the link goes · minecore[.]example · agent chose: See where the referral link really goes.\n");
    expect(how).toContain("Phone number · +447700900123 · agent chose: The number is the only contact.");
    expect(how).not.toMatch(/gamerush|\?c=|\/login|https?:|hxxp/);
    expect(how).not.toMatch(/ · \d+\.\d s\n/); // no per-check timing
    expect(how).toContain("9 checks · 2 rounds · 3 AI calls · 14 s");
  });

  it("never shows tracking or referral parameters, wherever a link appears", () => {
    const html = formatResult(
      result({
        explanation: { headline: "It sends you to minecore.example/r?c=gamerush0522 to sign up.", bullets: [], source: "ai", lang: "en" },
        evidence: [row("e1", { finding: "Listed: https://minecore.example/r?ref=abc&utm_source=sms&page=2", evidence: "https://minecore.example/r?c=x" })],
      }),
    );
    expect(html).not.toMatch(/gamerush|ref=abc|utm_|c=x/);
    expect(html).toContain("minecore[.]example/r to sign up.");
    expect(html).toContain("hxxps://minecore[.]example/r?page=2");
  });

  it("What to do: always numbered by us (model markers removed), caution line included", () => {
    const html = formatResult(result({ whatToDo: ["1. Don't pay.", "- Block the sender.", "3) Report it."], caution: "Never pay a fee to claim a prize." }));
    expect(html).toContain("<b>What to do</b>\n1. Don't pay.\n2. Block the sender.\n3. Report it.\nNever pay a fee to claim a prize.\n");
    const onlyCaution = formatResult(result({ whatToDo: [], caution: "Never pay a fee to claim a prize." }));
    expect(onlyCaution).toContain("<b>What to do</b>\nNever pay a fee to claim a prize.");
  });

  it("Pidgin headline and steps pass through as written", () => {
    const html = formatResult(result({ language: "pcm", explanation: { headline: "Dis message get scam sign.", bullets: [], source: "ai", lang: "pcm" }, whatToDo: ["No send money."] }));
    expect(html).toContain("Dis message get scam sign.");
    expect(html).toContain("1. No send money.");
  });
});

// ------------------------------------------------------------------ webhook route

const afterCallbacks: Array<() => unknown> = [];
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => afterCallbacks.push(fn) }));
const routeDeps = setup();
vi.mock("@/lib/telegram/deps", () => ({ botDeps: () => routeDeps.deps }));

describe("POST /api/telegram (webhook)", () => {
  const SECRET = "test-secret-0123456789";
  const post = (headers: Record<string, string>, body: unknown) =>
    new Request("http://localhost/api/telegram", { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });

  beforeEach(() => {
    afterCallbacks.length = 0;
    vi.stubEnv("TELEGRAM_WEBHOOK_SECRET", SECRET);
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "123:fake");
  });

  it("rejects a missing or wrong secret with 401, and does nothing", async () => {
    const { POST } = await import("@/app/api/telegram/route");
    expect((await POST(post({}, update({ text: "x" })))).status).toBe(401);
    expect((await POST(post({ "X-Telegram-Bot-Api-Secret-Token": "wrong" }, update({ text: "x" })))).status).toBe(401);
    expect((await POST(post({ "X-Telegram-Bot-Api-Secret-Token": `${SECRET}x` }, update({ text: "x" })))).status).toBe(401);
    expect(afterCallbacks).toHaveLength(0);
  });

  it("401 when the bot isn't configured, even with a header", async () => {
    vi.stubEnv("TELEGRAM_WEBHOOK_SECRET", "");
    const { POST } = await import("@/app/api/telegram/route");
    expect((await POST(post({ "X-Telegram-Bot-Api-Secret-Token": "" }, update({ text: "x" })))).status).toBe(401);
  });

  it("answers 200 at once and handles the update after the response", async () => {
    const { POST, maxDuration } = await import("@/app/api/telegram/route");
    expect(maxDuration).toBe(60);
    const res = await POST(post({ "X-Telegram-Bot-Api-Secret-Token": SECRET }, update({ text: "Pay the fee at parcel-fee.example" })));
    expect(res.status).toBe(200);
    expect(routeDeps.inputs).toHaveLength(0); // not yet: it runs after the response
    expect(afterCallbacks).toHaveLength(1);
    await afterCallbacks[0]();
    expect(routeDeps.inputs).toEqual([{ text: "Pay the fee at parcel-fee.example", image: undefined }]);
  });
});
