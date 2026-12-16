import { beforeEach, describe, expect, it } from "vitest";
import { runCheck, type CheckDeps } from "@/lib/agent";
import { MAX_TOOL_CALLS } from "@/lib/agent/guardrails";
import { EXPLAIN_SYSTEM_INSTRUCTION, FOLLOW_UP_SYSTEM_INSTRUCTION, PLAN_SYSTEM_INSTRUCTION, type AiExplanation } from "@/lib/agent/prompt";
import type { CheckEvent } from "@/lib/check/types";
import { resetQuotaState, runModelChain, type CallToolsFn, type FunctionCall, type GenerateFn } from "@/lib/extract/gemini";
import { SYSTEM_INSTRUCTION, type InputPart } from "@/lib/extract/prompt";
import type { AiExtraction } from "@/lib/extract/schema";
import { clearWikidataCache } from "@/lib/official/wikidata";
import { BOOTSTRAP_URL, resetBootstrap } from "@/lib/tools/domainAge";
import { ENDPOINT } from "@/lib/tools/safeBrowsing";
import { actionText } from "@/lib/verdict";
import { fakeHttp, json, ok, redirect, testDeps } from "../tools/helpers";

const LINK = "https://dhl-parcel.com/pay";
const MESSAGE = `DHL: Your parcel is on hold. Pay the ₦850 fee at ${LINK} today.`;

const reading = (over: Partial<AiExtraction> = {}): AiExtraction => ({
  language: "en",
  channelGuess: "sms",
  claimKind: "delivery",
  claimedSender: { name: "DHL", type: "courier", countryHint: "NG" },
  links: [LINK],
  phoneNumbers: [],
  ussdCodes: [],
  emails: [],
  amounts: [{ text: "₦850", currency: "NGN", value: 850 }],
  requestedActions: ["click_link", "pay"],
  patterns: [{ type: "unexpected_fee", quote: "Pay the ₦850 fee" }],
  highlights: [
    { quote: LINK, status: "red", reason: "Not DHL's website" },
    { quote: "Pay the ₦850 fee", status: "amber", reason: "Fee to release a parcel" },
  ],
  extractedText: null,
  ...over,
});

const goodExplanation = (over: Partial<AiExplanation> = {}): AiExplanation => ({
  headline: "The link in this message doesn't go to DHL's website.",
  bullets: [
    { text: "The link goes to a site that isn't DHL's.", evidenceRefs: ["e1"] },
    { text: "This point cites evidence that doesn't exist.", evidenceRefs: ["e99"] },
  ],
  whatToDo: ["one", "two", "three"],
  caution: null,
  ...over,
});

const textOf = (input: InputPart[]) => input.map((p) => (p.type === "text" ? p.text : "")).join("\n");

type ExplainReply = AiExplanation | string | ((input: string) => AiExplanation) | Error;

function setup(opts: {
  extraction?: AiExtraction | Error;
  explain?: ExplainReply;
  plan?: FunctionCall[] | Error;
  followUp?: FunctionCall[] | Error;
  routes?: Parameters<typeof fakeHttp>[0];
  message?: string;
} = {}) {
  const generateCalls: Array<{ model: string; system: string; input: string }> = [];
  const toolCalls: Array<{ model: string; system: string; input: string }> = [];
  const generate: GenerateFn = async ({ model, systemInstruction, input }) => {
    const text = textOf(input);
    generateCalls.push({ model, system: systemInstruction, input: text });
    const reply = systemInstruction === SYSTEM_INSTRUCTION ? (opts.extraction ?? reading()) : (opts.explain ?? goodExplanation());
    if (reply instanceof Error) throw reply;
    if (typeof reply === "string") return reply;
    return JSON.stringify(typeof reply === "function" ? reply(text) : reply);
  };
  const callTools: CallToolsFn = async ({ model, systemInstruction, input, tools }) => {
    // Only tools that could add something: the guardrails already cover these three.
    const names = tools.map((t) => t.name);
    expect(names).toContain("follow_link");
    for (const covered of ["safe_browsing", "lookalike_domain", "ussd_check"]) expect(names).not.toContain(covered);
    toolCalls.push({ model, system: systemInstruction, input: textOf(input) });
    const reply = systemInstruction === PLAN_SYSTEM_INSTRUCTION ? (opts.plan ?? []) : (opts.followUp ?? []);
    if (reply instanceof Error) throw reply;
    return reply;
  };
  const http = fakeHttp({
    [BOOTSTRAP_URL]: json({ services: [[["com"], ["https://rdap.test/"]]] }),
    [`POST ${ENDPOINT}?key=k`]: json({}),
    "https://rdap.test/domain/dhl-parcel.com": json({ events: [{ eventAction: "registration", eventDate: "2026-12-13T00:00:00Z" }] }),
    [`HEAD ${LINK}`]: ok(200),
    ...opts.routes,
  });
  const deps: CheckDeps = {
    ai: { generate, models: { main: "main-model", fallback: "fallback-model" }, retryDelayMs: 0, sleep: async () => {} },
    callTools,
    toolDeps: () => testDeps({ http, safeBrowsingKey: "k", dns: async () => true }),
    nonce: () => "0123456789abcdef",
  };
  const events: CheckEvent[] = [];
  const run = () => runCheck({ text: opts.message ?? MESSAGE }, deps, { emit: (e) => events.push(e) });
  return { run, generateCalls, toolCalls, http, events };
}

const http503 = () => Object.assign(new Error("high demand"), { status: 503 });
const call = (name: string, args: Record<string, unknown>): FunctionCall => ({ name, arguments: args });

beforeEach(() => {
  resetQuotaState();
  resetBootstrap();
  clearWikidataCache();
});

describe("agent loop: tool selection and guardrails", () => {
  it("runs the agent's checks with its reasons, plus the guardrails marked 'always checked'", async () => {
    const t = setup({ plan: [call("follow_link", { url: LINK, reason: "Claims to be DHL; see where it really goes." })] });
    const { result, diagnostics } = await t.run();

    const follow = result.trace.find((e) => e.tool === "follow_link")!;
    expect(follow).toMatchObject({ always: false, reason: "Claims to be DHL; see where it really goes.", round: 1 });
    const always = result.trace.filter((e) => e.always).map((e) => e.tool).sort();
    expect(always).toEqual(["domain_age", "lookalike_domain", "official_site", "safe_browsing", "warning_patterns"]);
    expect(result.trace.every((e) => typeof e.ms === "number" && e.evidenceIds)).toBe(true);
    expect(diagnostics.agentChose).toEqual([`follow_link ${LINK}`]);

    // Code decides: the link isn't DHL's official site (red fact), and the domain is 3 days old.
    expect(result.verdict).toBe("likely_scam");
    expect(result.mode).toBe("agent");
    expect(result.stats).toMatchObject({ geminiCalls: 3, toolRounds: 1, checks: 5 });
    expect(t.toolCalls).toHaveLength(1);
  });

  it("adds every guardrail when the agent picks nothing", async () => {
    const t = setup({ plan: [] });
    const { result } = await t.run();
    expect(result.trace.map((e) => e.tool).sort()).toEqual(["domain_age", "lookalike_domain", "official_site", "safe_browsing", "warning_patterns"]);
    expect(result.trace.every((e) => e.always && !e.reason)).toBe(true);
    expect(result.verdict).toBe("likely_scam");
  });

  it("refuses calls on targets the message doesn't contain, and unknown tools", async () => {
    const t = setup({
      plan: [
        call("follow_link", { url: "https://evil.example/", reason: "x" }),
        call("official_site", { brand: "Google", reason: "x" }),
        call("delete_everything", { reason: "x" }),
        call("phone_check", { number: "+2348030000009", reason: "x" }),
      ],
    });
    const { result, diagnostics } = await t.run();
    expect(diagnostics.rejectedCalls).toBe(4);
    expect(result.trace.some((e) => e.target.includes("evil.example") || e.target === "Google")).toBe(false);
    expect(t.http.calls.some((c) => c.url.includes("evil.example"))).toBe(false);
  });

  it("keeps a guardrail the agent also picked once, with its reason", async () => {
    const t = setup({ plan: [call("safe_browsing", { url: LINK, reason: "Check Google's phishing list." })] });
    const { result } = await t.run();
    const sb = result.trace.filter((e) => e.tool === "safe_browsing");
    expect(sb).toHaveLength(1);
    expect(sb[0]).toMatchObject({ always: true, reason: "Check Google's phishing list." });
  });

  it("never shows an agent reason with banned wording", async () => {
    const t = setup({ plan: [call("follow_link", { url: LINK, reason: "Make sure the link is safe." })] });
    const { result } = await t.run();
    expect(result.trace.find((e) => e.tool === "follow_link")!.reason).toBe("Picked by the agent.");
  });

  it("caps tool calls at 12, guardrails first", async () => {
    const links = ["https://a-one.com/x", "https://b-two.com/x", "https://c-three.com/x"];
    const phones = ["08090000001", "08090000002", "08090000003", "08090000004"];
    const message = `DHL: pay at ${links.join(" or ")}. Call ${phones.join(", ")}.`;
    const t = setup({
      message,
      extraction: reading({ links, phoneNumbers: phones, highlights: [] }),
      plan: [...links.map((url) => call("follow_link", { url, reason: "r" })), ...phones.map((number) => call("phone_check", { number, reason: "r" }))],
    });
    const { result } = await t.run();
    const calls = result.trace.filter((e) => e.tool !== "warning_patterns");
    expect(calls.length).toBe(MAX_TOOL_CALLS);
    for (const tool of ["safe_browsing", "domain_age", "lookalike_domain"]) expect(calls.filter((e) => e.tool === tool)).toHaveLength(3);
    expect(calls.filter((e) => e.tool === "official_site")).toHaveLength(1);
    expect(result.stats.checks).toBe(MAX_TOOL_CALLS);
  });
});

describe("agent loop: follow-up round", () => {
  const FINAL = "https://collect-fee.example/x";

  it("runs ONE follow-up round when a redirect reveals a new site (max 2 rounds)", async () => {
    const t = setup({
      plan: [call("follow_link", { url: LINK, reason: "See where it goes." })],
      routes: { [`HEAD ${LINK}`]: redirect(FINAL) },
      followUp: [
        call("domain_age", { domain: "collect-fee.example", reason: "The link ends on a new site; check its age." }),
        call("follow_link", { url: FINAL, reason: "Follow the new site too." }),
      ],
    });
    const { result } = await t.run();
    expect(result.stats.toolRounds).toBe(2);
    expect(t.toolCalls.map((c) => c.system)).toEqual([PLAN_SYSTEM_INSTRUCTION, FOLLOW_UP_SYSTEM_INSTRUCTION]);
    expect(t.toolCalls[1].input).toContain(FINAL);

    const round2 = result.trace.filter((e) => e.round === 2);
    expect(round2.map((e) => e.tool).sort()).toEqual(["domain_age", "follow_link", "lookalike_domain", "safe_browsing"]);
    expect(round2.find((e) => e.tool === "domain_age")).toMatchObject({ always: true, reason: "The link ends on a new site; check its age.", target: "collect-fee.example" });
    expect(result.stats.geminiCalls).toBe(4);
    // Safe Browsing on the new site also checks the hop it came from.
    const sbBodies = t.http.calls.filter((c) => c.url.startsWith(ENDPOINT)).map((c) => String(c.body));
    expect(sbBodies.some((b) => b.includes("collect-fee.example") && b.includes("dhl-parcel.com"))).toBe(true);
  });

  it("makes no follow-up call when nothing new turned up", async () => {
    const t = setup({ plan: [call("follow_link", { url: LINK, reason: "r" })] });
    const { result } = await t.run();
    expect(t.toolCalls).toHaveLength(1);
    expect(result.stats.toolRounds).toBe(1);
  });

  it("makes no planning call when there's nothing beyond the guardrails to investigate", async () => {
    const t = setup({
      message: "MTN: You won ₦50,000! Dial **21*08090000005# now.",
      extraction: reading({ claimedSender: { name: "MTN", type: "telecom", countryHint: "NG" }, links: [], ussdCodes: ["**21*08090000005#"], requestedActions: ["dial_code"], patterns: [], highlights: [], claimKind: "prize_or_airdrop" }),
    });
    const { result } = await t.run();
    expect(t.toolCalls).toHaveLength(0);
    expect(result.verdict).toBe("likely_scam");
    expect(result.whatToDo[0]).toBe(actionText("dont_dial_forward", "en", { code: "**21*08090000005#" }));
    expect(result.stats.geminiCalls).toBe(2);
  });
});

describe("agent loop: failure paths", () => {
  it("planning busy -> quick check: guardrails + fixed checks, template explanation, still a verdict", async () => {
    const t = setup({ plan: http503() });
    const { result } = await t.run();
    expect(result.mode).toBe("quick");
    expect(result.trace.every((e) => e.always && !e.reason)).toBe(true);
    expect(result.trace.map((e) => e.tool)).toContain("follow_link");
    expect(result.verdict).toBe("likely_scam");
    expect(result.explanation.source).toBe("template");
    // No explanation call in quick mode.
    expect(t.generateCalls.filter((c) => c.system === EXPLAIN_SYSTEM_INSTRUCTION)).toHaveLength(0);
    // Extraction (1) + planning: main, one 503 retry on main, then the fallback (3).
    expect(result.stats.geminiCalls).toBe(4);
  });

  it("reading busy -> quick check without any planning call", async () => {
    const t = setup({ extraction: Object.assign(new Error("quota"), { status: 429 }) });
    const { result } = await t.run();
    expect(result.aiStatus).toBe("busy");
    expect(result.mode).toBe("quick");
    expect(t.toolCalls).toHaveLength(0);
    expect(result.evidence.length).toBeGreaterThan(0);
  });

  const dailyQuota = () =>
    Object.assign(new Error('{"error":{"code":429,"status":"RESOURCE_EXHAUSTED","details":[{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]}}'), { status: 429 });

  it("every model's DAILY quota used up -> no-AI quick check labelled 'limit', and later checks skip the AI", async () => {
    const t = setup({ extraction: dailyQuota() });
    const { result } = await t.run();
    expect(result).toMatchObject({ aiStatus: "limit", mode: "quick", quickReason: "limit" });
    expect(result.explanation.source).toBe("template");
    expect(result.verdict).toBeTruthy();
    expect(result.evidence.length).toBeGreaterThan(0);
    expect(t.events.find((e) => e.type === "plan")).toMatchObject({ mode: "quick", quickReason: "limit" });
    const first = t.generateCalls.length;
    expect(first).toBe(2); // main + fallback, each answered with the daily-quota 429

    // Until Pacific midnight, spent models are skipped without a request.
    const again = await t.run();
    expect(again.result.aiStatus).toBe("limit");
    expect(t.generateCalls.length).toBe(first);
    expect(again.result.stats.geminiCalls).toBe(0);
  });

  it("planning out of daily quota on every model -> quick check labelled 'limit'", async () => {
    const t = setup({ plan: dailyQuota() });
    const { result } = await t.run();
    expect(result).toMatchObject({ aiStatus: "ok", mode: "quick", quickReason: "limit" });
  });

  it("a per-minute 429 is 'busy', not 'limit'", async () => {
    const t = setup({ plan: Object.assign(new Error("GenerateRequestsPerMinutePerProjectPerModel"), { status: 429 }) });
    const { result } = await t.run();
    expect(result).toMatchObject({ mode: "quick", quickReason: "busy" });
  });

  it("the chain says 'quota' only when EVERY model's daily quota is spent", async () => {
    const models = { main: "a", fallback: "b" };
    const mixed = await runModelChain({ models, retryDelayMs: 0 }, async (m) => {
      throw m === "a" ? dailyQuota() : Object.assign(new Error("busy"), { status: 503 });
    });
    expect(mixed).toMatchObject({ ok: false, failure: "server" });
    const spent = await runModelChain({ models, retryDelayMs: 0 }, async () => {
      throw dailyQuota();
    });
    expect(spent).toMatchObject({ ok: false, failure: "quota", attempts: 1 }); // "a" was already marked spent
  });

  it("explanation fails -> template", async () => {
    const t = setup({ plan: [], explain: "not json at all" });
    const { result, diagnostics } = await t.run();
    expect(result.explanation.source).toBe("template");
    expect(diagnostics.explanation).toBe("busy");
    // The template names the scam type (a parcel fee message), never a generic line.
    expect(result.explanation.headline).toBe("This looks like a fake delivery notice made to get a fee or your card details.");
    expect(result.explanation.bullets.every((b) => result.evidence.some((e) => e.id === b.evidenceRefs[0]))).toBe(true);
  });
});

describe("agent loop: explanation checks", () => {
  it("uses a valid explanation and drops bullets without valid evidence refs", async () => {
    const t = setup({ plan: [] });
    const { result, diagnostics } = await t.run();
    expect(diagnostics.explanation).toBe("ai");
    expect(result.explanation).toMatchObject({ source: "ai", headline: "The link in this message doesn't go to DHL's website.", lang: "en" });
    expect(result.explanation.bullets).toEqual([{ text: "The link goes to a site that isn't DHL's.", evidenceRefs: ["e1"] }]);
    // English: the server's own steps, not the model's rewrite.
    expect(result.whatToDo).not.toContain("one");
  });

  it.each([
    ["unsafe_wording", goodExplanation({ headline: "Don't worry, this message is safe." })],
    ["unsafe_wording", goodExplanation({ bullets: [{ text: "E dey real, no wahala.", evidenceRefs: ["e1"] }] })],
    ["unsafe_wording", goodExplanation({ bullets: [{ text: "Le lien est sûr.", evidenceRefs: ["e1"] }] })],
    ["contradicts_verdict", goodExplanation({ bullets: [{ text: "This is not a scam.", evidenceRefs: ["e1"] }] })],
    ["no_valid_bullets", goodExplanation({ bullets: [{ text: "Unsupported claim.", evidenceRefs: ["e42"] }] })],
  ] as const)("rejects %s and falls back to the template", async (reason, explain) => {
    const t = setup({ plan: [], explain });
    const { result, diagnostics } = await t.run();
    expect(diagnostics.explanation).toBe(reason);
    expect(result.explanation.source).toBe("template");
    expect(result.verdict).toBe("likely_scam");
  });

  it("Pidgin message: Pidgin steps from the server's own wording", async () => {
    const t = setup({ plan: [], extraction: reading({ language: "pcm" }) });
    const { result } = await t.run();
    expect(result.language).toBe("pcm");
    expect(result.whatToDo).toContain(actionText("dont_pay", "pcm"));
  });

  it("other languages: the model's rewrite of the steps, if it keeps the count and passes the checks", async () => {
    const explain = (input: string) => {
      const steps = input.match(/^\d+\. /gm)?.length ?? 0;
      return goodExplanation({ whatToDo: Array.from({ length: steps }, (_, i) => `Étape ${i + 1}`) });
    };
    const t = setup({ plan: [], extraction: reading({ language: "fr" }), explain });
    const { result } = await t.run();
    expect(result.whatToDo[0]).toBe("Étape 1");
    expect(t.generateCalls.find((c) => c.system === EXPLAIN_SYSTEM_INSTRUCTION)!.input).toContain("Reply language: fr");
  });

  it("fences the message and tool results as data with the nonce", async () => {
    const t = setup({ plan: [] });
    await t.run();
    const explainInput = t.generateCalls.find((c) => c.system === EXPLAIN_SYSTEM_INSTRUCTION)!.input;
    const body = explainInput.split("<<<DATA 0123456789abcdef>>>")[1];
    expect(body).toContain(MESSAGE);
    expect(body).toContain("<<<END DATA 0123456789abcdef>>>");
    expect(body).toMatch(/^e1 \[VERIFIED FACT|^e1 \[WARNING PATTERN/m);
    expect(EXPLAIN_SYSTEM_INSTRUCTION).not.toContain(MESSAGE);
    expect(t.toolCalls[0]?.input ?? "").toContain("<<<DATA 0123456789abcdef>>>");
  });
});

describe("agent loop: streaming events and linking", () => {
  it("emits reading -> plan -> each check -> verdict -> result, in order", async () => {
    const t = setup({ plan: [call("follow_link", { url: LINK, reason: "r" })] });
    const { result } = await t.run();
    const types = t.events.map((e) => (e.type === "stage" ? `stage:${e.stage}` : e.type));
    expect(types.slice(0, 3)).toEqual(["stage:reading", "reading", "stage:planning"]);
    expect(types.filter((x) => x === "check")).toHaveLength(result.trace.length);
    expect(types.indexOf("plan")).toBeLessThan(types.indexOf("check"));
    expect(types.indexOf("stage:deciding")).toBeGreaterThan(types.lastIndexOf("check"));
    expect(types.slice(-3)).toEqual(["verdict", "stage:explaining", "result"]);
    // Every evidence row reached the page exactly once before the result.
    const streamed = t.events.flatMap((e) => (e.type === "check" ? e.rows.map((r) => r.id) : []));
    expect(new Set(streamed).size).toBe(streamed.length);
    expect(streamed.sort()).toEqual(result.evidence.map((e) => e.id).sort());
  });

  it("links highlighted phrases to their evidence rows, and rows back to exact words", async () => {
    const t = setup({ plan: [call("follow_link", { url: LINK, reason: "r" })] });
    const { result } = await t.run();
    const linkMark = result.highlights.find((h) => h.quote === LINK)!;
    expect(linkMark.evidenceIds!.length).toBeGreaterThan(0);
    const linked = result.evidence.filter((e) => linkMark.evidenceIds!.includes(e.id)).map((e) => e.name);
    expect(linked).toEqual(expect.arrayContaining(["Google Safe Browsing", "Domain registration", "Official website"]));
    const fee = result.highlights.find((h) => h.quote === "Pay the ₦850 fee")!;
    expect(result.evidence.find((e) => e.id === fee.evidenceIds![0])!.name).toBe("Unexpected fee");
    for (const e of result.evidence) for (const q of e.quotes ?? []) expect(MESSAGE).toContain(q);
  });

  it("never logs or returns a banned word in model-written text", async () => {
    const t = setup({ plan: [call("follow_link", { url: LINK, reason: "r" })] });
    const { result } = await t.run();
    const modelText = [result.explanation.headline, ...result.explanation.bullets.map((b) => b.text), ...result.whatToDo].join(" ");
    expect(modelText.replace(/Safe Browsing/g, "")).not.toMatch(/\bsafe\b|legit|genuine|guarantee/i);
  });
});
