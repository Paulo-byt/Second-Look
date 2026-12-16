import { describe, expect, it } from "vitest";
import { createExecutor } from "@/lib/agent/executor";
import { templateExplanation, validateExplanation } from "@/lib/agent/explain";
import { capSpecs, dedupeSpecs, guardrailSpecs, quickSpecs } from "@/lib/agent/guardrails";
import { contradictsVerdict, isUnsafeText } from "@/lib/agent/safety";
import { allowedTargets, planTools, resolveCall, specKey, type CheckSpec } from "@/lib/agent/tools";
import { splitOfficialDomains } from "@/lib/check/official-list";
import { replayEvents } from "@/lib/check/replay";
import type { CheckResponse, EvidenceItem } from "@/lib/check/types";
import { applyEvent, EMPTY_VIEW, parseLines, stepText } from "@/lib/check/view";
import { scrubEvent, scrubResult } from "@/lib/agent/scrub";
import type { Claims } from "@/lib/extract/types";
import { NetError } from "@/lib/net/http";
import { evidenceLabel, toolResult } from "@/lib/tools/types";
import { fakeHttp, testDeps } from "../tools/helpers";

const claims = (over: Partial<Claims> = {}): Claims => ({
  language: "en",
  channelGuess: "sms",
  claimKind: "delivery",
  claimedSender: { name: "DHL", type: "courier", countryHint: null },
  links: [{ raw: "dhl-parcel.example/pay", url: "dhl-parcel.example/pay", host: "dhl-parcel.example", obfuscated: false, source: "both" }],
  phoneNumbers: [{ raw: "0809 000 0001", e164: "+2348090000001", country: "NG", valid: true, source: "both" }],
  ussdCodes: [{ raw: "*123#", code: "*123#", source: "both" }],
  emails: [{ raw: "help@dhl-help.example", address: "help@dhl-help.example", domain: "dhl-help.example", source: "both" }],
  amounts: [],
  requestedActions: ["click_link"],
  patterns: [{ type: "urgency", quote: "today" }],
  ...over,
});

describe("safety wording", () => {
  it.each([
    "This message is safe.",
    "It looks legit.",
    "A genuine notice from your bank.",
    "We guarantee it.",
    "Definitely real.",
    "100% fine",
    "No wahala, e real.",
    "Na original message be this.",
    "Le message est sûr.",
    "C'est sans danger.",
    "Es seguro.",
    "Babu matsala.",
    "Your money is guaranteed.",
    "It promises guaranteed returns, and this platform is guaranteed to pay.",
  ])("rejects %j", (text) => expect(isUnsafeText(text)).toBe(true));

  it.each([
    "Google Safe Browsing lists this link as phishing.",
    "Not on Google Safe Browsing's list.",
    "Don't pay the fee.",
    "Make sure you check your balance first.",
    "Dis message get clear sign say na scam.",
    "It promises guaranteed returns of 7% a day, which no real investment can.",
    "Schemes that offer guaranteed daily profits usually stop paying.",
  ])("allows %j", (text) => expect(isUnsafeText(text)).toBe(false));

  it("catches text that contradicts the verdict", () => {
    expect(contradictsVerdict("This is not a scam.", "likely_scam")).toBe(true);
    expect(contradictsVerdict("You can trust this sender.", "suspicious")).toBe(true);
    expect(contradictsVerdict("This is a scam message.", "no_scam_signs")).toBe(true);
    expect(contradictsVerdict("Na scam be this.", "cant_confirm")).toBe(true);
    expect(contradictsVerdict("The link isn't DHL's website.", "likely_scam")).toBe(false);
    expect(contradictsVerdict("We found no scam signs in what we checked.", "no_scam_signs")).toBe(false);
  });
});

describe("resolveCall: the model can only point at what the message contains", () => {
  const c = claims();
  const allowed = allowedTargets(c);
  const text = "DHL: pay at dhl-parcel.example/pay or call 0809 000 0001, dial *123#. Also FedEx.";
  const r = (name: string, args: Record<string, unknown>) => resolveCall({ name, arguments: { reason: "why", ...args } }, allowed, text, 1);

  it("matches links however the model writes them", () => {
    expect(r("follow_link", { url: "dhl-parcel.example/pay" })?.target).toBe("http://dhl-parcel.example/pay");
    expect(r("safe_browsing", { url: "http://dhl-parcel.example/pay" })?.target).toBe("http://dhl-parcel.example/pay");
    expect(r("follow_link", { url: "https://other.example/" })).toBeNull();
  });

  it("normalises domains to the site, and allows email domains", () => {
    expect(r("domain_age", { domain: "dhl-parcel.example" })?.target).toBe("dhl-parcel.example");
    expect(r("domain_age", { domain: "dhl-help.example" })?.key).toBe(specKey("domain_age", "dhl-help.example"));
    expect(r("domain_age", { domain: "google.com" })).toBeNull();
  });

  it("brands: the claimed sender, or a listed brand named in the message", () => {
    expect(r("official_site", { brand: "dhl" })?.target).toBe("DHL");
    expect(r("official_site", { brand: "FedEx" })?.target).toBe("FedEx");
    expect(r("official_site", { brand: "PayPal" })).toBeNull();
  });

  it("phones by digits, codes without spaces", () => {
    expect(r("phone_check", { number: "+234 809 000 0001" })?.target).toBe("+2348090000001");
    expect(r("phone_check", { number: "08090000001" })?.target).toBe("+2348090000001");
    expect(r("phone_check", { number: "08090000009" })).toBeNull();
    expect(r("ussd_check", { code: "* 123 #" })?.target).toBe("*123#");
  });

  it("refuses unknown tools and keeps reasons short and clean", () => {
    expect(r("run_shell", {})).toBeNull();
    expect(r("follow_link", { url: "dhl-parcel.example/pay", reason: "x".repeat(400) })!.reason!.length).toBeLessThanOrEqual(140);
    expect(r("follow_link", { url: "dhl-parcel.example/pay", reason: "Check it's legit" })!.reason).toBe("Picked by the agent.");
  });
});

describe("planTools: a small planning request", () => {
  const names = (t: Parameters<typeof planTools>[0]) => planTools(t).map((d) => d.name).sort();
  it("never offers checks the guardrails already run", () => {
    const all = names({ links: 2, phones: 1, emails: 1 });
    expect(all).toEqual(["domain_age", "follow_link", "official_site", "phone_check"]);
  });
  it("offers only what the message has targets for", () => {
    expect(names({ links: 1, phones: 0, emails: 0 })).toEqual(["follow_link", "official_site"]);
    expect(names({ links: 0, phones: 1, emails: 0 })).toEqual(["official_site", "phone_check"]);
  });
});

describe("guardrails", () => {
  it("always: SB + age + look-alike per link, USSD per code, official for an org, patterns", () => {
    const specs = guardrailSpecs(claims());
    expect(specs.map((s) => `${s.tool}:${s.target}`)).toEqual([
      "safe_browsing:http://dhl-parcel.example/pay",
      "domain_age:dhl-parcel.example",
      "lookalike_domain:http://dhl-parcel.example/pay",
      "ussd_check:*123#",
      "official_site:DHL",
      "warning_patterns:message wording",
    ]);
    expect(specs.every((s) => s.always && s.round === 1)).toBe(true);
  });

  it("no official lookup for a friend or an unnamed sender", () => {
    expect(guardrailSpecs(claims({ claimedSender: { name: "Mummy", type: "family_or_friend", countryHint: null } })).some((s) => s.tool === "official_site")).toBe(false);
    expect(guardrailSpecs(claims({ claimedSender: { name: null, type: "bank", countryHint: null } })).some((s) => s.tool === "official_site")).toBe(false);
  });

  it("no official lookup when the sender is a short code or a number, only a named brand", () => {
    for (const name of ["20232", "+234 809 000 0001", "0809-000-0001", "*123#", "VN-20232"]) {
      const c = claims({ claimedSender: { name, type: "bank", countryHint: null } });
      expect(guardrailSpecs(c).some((s) => s.tool === "official_site"), name).toBe(false);
      expect(allowedTargets(c).brands, name).toEqual([]);
      expect(resolveCall({ name: "official_site", arguments: { brand: name, reason: "why" } }, allowedTargets(c), `From ${name}: pay now`, 1), name).toBeNull();
    }
    for (const name of ["MTN", "GTBank", "DHL Express", "7-Eleven"]) {
      expect(guardrailSpecs(claims({ claimedSender: { name, type: "bank", countryHint: null } })).some((s) => s.tool === "official_site"), name).toBe(true);
    }
  });

  it("quick mode adds link following and phone checks", () => {
    const tools = quickSpecs(claims()).map((s) => s.tool);
    expect(tools).toEqual(expect.arrayContaining(["follow_link", "phone_check", "safe_browsing"]));
  });

  it("dedupe keeps 'always' and the agent's reason; cap keeps guardrails first", () => {
    const g: CheckSpec = { key: "a", tool: "safe_browsing", target: "u", always: true, round: 1 };
    const agent: CheckSpec = { key: "a", tool: "safe_browsing", target: "u", always: false, reason: "why", round: 1 };
    expect(dedupeSpecs([g, agent])).toEqual([{ ...g, reason: "why" }]);
    const extra = (k: string): CheckSpec => ({ key: k, tool: "phone_check", target: k, always: false, round: 1 });
    const capped = capSpecs([extra("x"), g, extra("y")], 2);
    expect(capped.map((s) => s.key)).toEqual(["a", "x"]);
  });
});

describe("evidence labels (web, bot and agent prompt share them)", () => {
  it("VERIFIED FACT only on a fact that found something; neutral rows are CHECKED", () => {
    expect(evidenceLabel({ kind: "fact", status: "red" })).toBe("Verified fact");
    expect(evidenceLabel({ kind: "fact", status: "amber" })).toBe("Verified fact");
    expect(evidenceLabel({ kind: "fact", status: "green" })).toBe("Verified fact");
    expect(evidenceLabel({ kind: "pattern", status: "amber" })).toBe("Warning pattern");
    expect(evidenceLabel({ kind: "fact", status: "unknown" })).toBe("Checked");
    expect(evidenceLabel({ kind: "pattern", status: "unknown" })).toBe("Checked");
    expect(evidenceLabel({ kind: "fact", status: "unknown", unavailable: true })).toBe("Couldn't check");
  });
});

describe("What to do steps", () => {
  it("lose any list marker, so every surface numbers them once", () => {
    expect(["1. Don't pay.", "2) Block them.", "(3) Report.", "- Call your bank.", "• Wait.", "Plain step."].map(stepText)).toEqual([
      "Don't pay.",
      "Block them.",
      "Report.",
      "Call your bank.",
      "Wait.",
      "Plain step.",
    ]);
    expect(stepText("100 naira is not a fee.")).toBe("100 naira is not a fee.");
  });
});

describe("link scrubbing before anything leaves the server", () => {
  const ev = (finding: string, evidence = ""): EvidenceItem => ({ ...toolResult({ name: "Where the link goes", kind: "fact", status: "unknown", finding, evidence, source: "s" }), id: "e1" });
  it("cleans the trace, evidence, explanation and steps, never the message or its quotes", () => {
    const link = "https://miner.example/r?c=gamerush0522";
    const quoted = { ...ev(`Goes to ${link}.`, link), quotes: [link] };
    const r = scrubResult({
      verdict: "suspicious",
      explanation: { headline: `Sign-up link ${link}`, bullets: [{ text: `See ${link}`, evidenceRefs: ["e1"] }], source: "ai", lang: "en" },
      whatToDo: [`Don't open ${link}`],
      caution: null,
      incomplete: [],
      language: "en",
      evidence: [quoted],
      highlights: [],
      message: { text: `Join ${link}`, source: "text" },
      claims: {} as CheckResponse["claims"],
      aiStatus: "ok",
      mode: "agent",
      trace: [{ id: "c1", tool: "follow_link", target: link, round: 1, always: false, reason: `Follow ${link}` }],
      stats: { geminiCalls: 3, toolRounds: 1, checks: 1, ms: 1 },
    });
    const shown = JSON.stringify({ ...r, message: null, evidence: r.evidence.map((e) => ({ ...e, quotes: undefined })) });
    expect(shown).not.toContain("gamerush");
    expect(r.trace[0].target).toBe("https://miner.example/r");
    expect(r.message.text).toBe(`Join ${link}`);
    expect(r.evidence[0].quotes).toEqual([link]);
    const e = scrubEvent({ type: "check", entry: { id: "c1", tool: "safe_browsing", target: link, round: 1, always: true }, rows: [ev("x", link)] });
    expect(JSON.stringify(e)).not.toContain("gamerush");
  });
});

describe("explanation validation", () => {
  const evidence: EvidenceItem[] = [
    { ...toolResult({ name: "Official website", kind: "fact", status: "red", finding: "Not DHL's site.", evidence: "", source: "s" }), id: "e1" },
    { ...toolResult({ name: "Urgency", kind: "pattern", status: "amber", finding: "Rushes you.", evidence: "", source: "s" }), id: "e2" },
  ];
  const ctx = { verdict: "likely_scam" as const, evidence, language: "en", steps: 2, hasCaution: false };

  it("keeps bullets with valid refs, drops the rest, cleans whitespace", () => {
    const v = validateExplanation(
      { headline: "  The link isn't DHL's. ", bullets: [{ text: "Not DHL.", evidenceRefs: ["e1", "e9"] }, { text: "No refs.", evidenceRefs: [] }], whatToDo: ["a"], caution: null },
      ctx,
    );
    expect(v.ok && v.explanation).toEqual({ headline: "The link isn't DHL's.", bullets: [{ text: "Not DHL.", evidenceRefs: ["e1"] }], source: "ai", lang: "en" });
    // Wrong number of steps: the server's own steps are kept.
    expect(v.ok && v.whatToDo).toBeNull();
    expect(v.ok && v.droppedBullets).toBe(1);
  });

  it("with no evidence at all, a headline-only explanation is fine (nothing to cite)", () => {
    const v = validateExplanation(
      { headline: "A message like this can't prove money arrived.", bullets: [{ text: "Uncited.", evidenceRefs: [] }], whatToDo: [], caution: null },
      { ...ctx, verdict: "cant_confirm", evidence: [], steps: 0 },
    );
    expect(v.ok && v.explanation.bullets).toEqual([]);
    const withEvidence = validateExplanation({ headline: "h", bullets: [{ text: "Uncited.", evidenceRefs: [] }], whatToDo: [], caution: null }, ctx);
    expect(withEvidence).toEqual({ ok: false, reason: "no_valid_bullets" });
  });

  it("template: headline + the strongest findings, each citing its row", () => {
    const t = templateExplanation("likely_scam", evidence, "pcm");
    expect(t.headline).toBe("Dis message get clear sign say na scam.");
    expect(t.bullets).toEqual([
      { text: "Not DHL's site.", evidenceRefs: ["e1"] },
      { text: "Rushes you.", evidenceRefs: ["e2"] },
    ]);
  });
});

describe("executor: stored demo results", () => {
  it("uses the dated snapshot per tool when a demo link can't be reached", async () => {
    const stored = [
      toolResult({ name: "Google Safe Browsing", kind: "fact", status: "red", finding: "Listed.", evidence: "", source: "Google Safe Browsing", checkedAt: "2026-12-16T06:47:28Z" }),
      toolResult({ name: "Domain registration", kind: "fact", status: "amber", finding: "Registered 3 months ago.", evidence: "", source: "RDAP", checkedAt: "2026-12-16T06:47:28Z" }),
    ];
    const c = claims({ links: [{ raw: "https://gone.example.com/x", url: "https://gone.example.com/x", host: "gone.example.com", obfuscated: false, source: "both" }] });
    const ex = createExecutor(c, { snapshotFor: (u) => (u === "https://gone.example.com/x" ? stored : null) });
    const deps = testDeps({ http: fakeHttp({ "https://gone.example.com/x": new NetError("timeout", "slow") }), safeBrowsingKey: "k" });
    const sb = await ex.run({ key: "1", tool: "safe_browsing", target: "https://gone.example.com/x", always: true, round: 1 }, deps);
    expect(sb).toEqual([stored[0]]);
    const age = await ex.run({ key: "2", tool: "domain_age", target: "example.com", always: true, round: 1 }, deps);
    expect(age).toEqual([stored[1]]);
  });
});

describe("streaming view", () => {
  const result = {
    verdict: "suspicious",
    explanation: { headline: "h", bullets: [], source: "ai", lang: "en" },
    whatToDo: ["w"],
    caution: null,
    incomplete: [],
    language: "en",
    evidence: [{ ...toolResult({ name: "Urgency", kind: "pattern", status: "amber", finding: "f", evidence: "", source: "s" }), id: "e1" }],
    highlights: [],
    message: { text: "t", source: "text" },
    claims: claims(),
    aiStatus: "ok",
    mode: "agent",
    trace: [{ id: "c1", tool: "warning_patterns", target: "message wording", round: 1, always: true, ms: 1, evidenceIds: ["e1"] }],
    stats: { geminiCalls: 3, toolRounds: 1, checks: 0, ms: 1000 },
  } satisfies CheckResponse;

  it("replays a stored result as the same event sequence, and the reducer rebuilds it", () => {
    const events = replayEvents(result);
    expect(events.map((e) => e.type)).toEqual(["stage", "reading", "stage", "plan", "stage", "check", "stage", "verdict", "stage", "result"]);
    const plan = events.find((e) => e.type === "plan")!;
    expect(plan.type === "plan" && plan.checks[0]).not.toHaveProperty("ms");
    let view = EMPTY_VIEW;
    for (const e of events.slice(0, -1)) view = applyEvent(view, e);
    expect(view.doneIds).toEqual(["c1"]);
    expect(view.evidence.map((e) => e.id)).toEqual(["e1"]);
    expect(view.verdict?.verdict).toBe("suspicious");
    expect(view.complete).toBe(false);
    view = applyEvent(view, events.at(-1)!);
    expect(view.complete).toBe(true);
    expect(view.explanation?.headline).toBe("h");
  });

  it("parses NDJSON across chunk boundaries", () => {
    const line = JSON.stringify({ type: "stage", stage: "planning" });
    const a = parseLines(line.slice(0, 10));
    expect(a.events).toEqual([]);
    const b = parseLines(a.rest + line.slice(10) + "\n{broken\n");
    expect(b.events).toEqual([{ type: "stage", stage: "planning" }]);
    expect(b.rest).toBe("");
  });
});

describe("official-website list folding", () => {
  it("shows the primary domain first and counts the rest", () => {
    expect(splitOfficialDomains("Official website", "dhl-parcel-fee.example · official: dhl.com, dhl.co.uk, dhl.es")).toEqual({
      prefix: "dhl-parcel-fee.example · ",
      label: "official: ",
      domains: ["dhl.com", "dhl.co.uk", "dhl.es"],
    });
    expect(splitOfficialDomains("Official website", "mtn.ng, mtn.com, mtn.co.za")?.domains).toHaveLength(3);
  });
  it("leaves single domains and other rows alone", () => {
    expect(splitOfficialDomains("Official website", "paypal.com")).toBeNull();
    expect(splitOfficialDomains("Official website", "x.example · official: paypal.com")).toBeNull();
    expect(splitOfficialDomains("Google Safe Browsing", "a.com, b.com")).toBeNull();
  });
});
