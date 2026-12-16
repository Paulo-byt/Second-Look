import { describe, expect, it } from "vitest";
import { isUnsafeText } from "@/lib/agent/safety";
import { TEST_MESSAGES } from "@/lib/check/examples";
import { VERDICTS } from "@/lib/check/types";
import type { Claims, PatternFind } from "@/lib/extract/types";
import type { Action, ClaimKind, PatternType, SenderType } from "@/lib/extract/schema";
import { demoLink } from "@/lib/demo/links";
import { findOfficialByName } from "@/lib/official/registry";
import { SAFE_BROWSING_SOURCE } from "@/lib/tools/attribution";
import * as domainAge from "@/lib/tools/domainAge";
import * as lookalikeDomain from "@/lib/tools/lookalikeDomain";
import * as officialSite from "@/lib/tools/officialSite";
import * as phoneNumber from "@/lib/tools/phoneNumber";
import { toolResult, type ToolResult } from "@/lib/tools/types";
import * as ussdCode from "@/lib/tools/ussdCode";
import * as warningPatterns from "@/lib/tools/warningPatterns";
import { ACTION_IDS, actionText, CAUTION_IDS, cautionText, decideVerdict, headlineText, highRiskRequest } from "@/lib/verdict";
import { testDeps } from "../tools/helpers";

// ------------------------------------------------------------------ builders

function claims(over: {
  kind?: ClaimKind | null;
  sender?: { name?: string | null; type?: SenderType; countryHint?: string | null };
  actions?: Action[];
  patterns?: PatternType[];
  links?: string[];
  phones?: Array<{ raw: string; e164: string }>;
  ussd?: string[];
  language?: string;
} = {}): Claims {
  return {
    language: over.language ?? "en",
    channelGuess: "sms",
    claimKind: over.kind === undefined ? "other" : over.kind,
    claimedSender: { name: null, type: "unknown", countryHint: null, ...over.sender },
    links: (over.links ?? []).map((url) => ({ raw: url, url, host: new URL(url).hostname, obfuscated: false, source: "both" as const })),
    phoneNumbers: (over.phones ?? []).map((p) => ({ ...p, country: "NG", valid: true, source: "both" as const })),
    ussdCodes: (over.ussd ?? []).map((c) => ({ raw: c, code: c, source: "both" as const })),
    emails: [],
    amounts: [],
    requestedActions: over.actions ?? [],
    patterns: (over.patterns ?? []).map((type): PatternFind => ({ type, quote: `quote for ${type}` })),
  };
}

const fact = (name: string, status: ToolResult["status"], extra: Partial<ToolResult> = {}) =>
  toolResult({ name, kind: "fact", status, finding: `${name} finding (${status})`, evidence: "", source: "test", ...extra });
const pattern = (type: PatternType) => warningPatterns.run({ patterns: [{ type, quote: `quote for ${type}` }] })[0];

const official = (name: string): officialSite.Official => {
  const e = findOfficialByName(name)!;
  return { name: e.name, domains: e.domains, source: "Curated list" };
};
const linkTo = (url: string) => ({ url, host: new URL(url).hostname, finalHost: null });
const sbListed = (url: string) =>
  toolResult({ name: "Google Safe Browsing", kind: "fact", status: "red", finding: "Google Safe Browsing lists this link as phishing (social engineering).", evidence: `${url} · SOCIAL_ENGINEERING`, source: SAFE_BROWSING_SOURCE });
const sbClear = toolResult({ name: "Google Safe Browsing", kind: "fact", status: "unknown", finding: "Not on Google's known-threat list (new scam sites often aren't yet).", evidence: "", source: SAFE_BROWSING_SOURCE });
const sbDown = toolResult({ name: "Google Safe Browsing", kind: "fact", status: "unknown", finding: "Couldn't check Google Safe Browsing right now.", evidence: "", source: SAFE_BROWSING_SOURCE, unavailable: true });

// ------------------------------------------------------------------ rules

describe("decideVerdict: rules", () => {
  it("LIKELY SCAM needs at least one red FACT", () => {
    const v = decideVerdict({ claims: claims(), evidence: [sbListed("https://x.example/")] });
    expect(v.verdict).toBe("likely_scam");
    expect(v.reasons).toEqual(["red_fact:Google Safe Browsing"]);
  });

  it("a red PATTERN alone is never Likely scam (max Suspicious)", () => {
    const v = decideVerdict({ claims: claims({ actions: ["share_code"], patterns: ["credential_request"] }), evidence: [pattern("credential_request")] });
    expect(pattern("credential_request").status).toBe("red");
    expect(v.verdict).toBe("suspicious");
  });

  it.each<[Action[], ClaimKind | null]>([
    [["send_money"], "money_request"],
    [["pay"], "delivery"],
    [["share_code"], "other"],
    [["share_personal_info"], "prize_or_airdrop"],
    [["install_app"], "other"],
    [["click_link"], "login_or_verify"],
    [["click_link"], "account_problem"],
  ])("SUSPICIOUS: high-risk request %j (%s) with a warning pattern", (actions, kind) => {
    expect(highRiskRequest(claims({ actions, kind }))).toBe(true);
    expect(decideVerdict({ claims: claims({ actions, kind, patterns: ["urgency"] }), evidence: [pattern("urgency")] }).verdict).toBe("suspicious");
  });

  it("a high-risk request without any warning pattern isn't Suspicious on its own", () => {
    expect(decideVerdict({ claims: claims({ actions: ["pay"], kind: "routine_info" }), evidence: [] }).verdict).toBe("no_scam_signs");
  });

  it("clicking a link isn't high-risk unless the message is about logging in or an account problem", () => {
    expect(highRiskRequest(claims({ actions: ["click_link"], kind: "marketing" }))).toBe(false);
    expect(decideVerdict({ claims: claims({ actions: ["click_link"], kind: "marketing", patterns: ["prize"] }), evidence: [pattern("prize")] }).verdict).toBe("no_scam_signs");
  });

  it("SUSPICIOUS: an amber fact (new domain, free hosting, brand-in-domain) without an official match", () => {
    const v = decideVerdict({ claims: claims(), evidence: [fact("Domain registration", "amber")] });
    expect(v.verdict).toBe("suspicious");
    expect(v.reasons).toContain("amber_fact:Domain registration");
  });

  it("an amber fact next to an official-website match is not Suspicious", () => {
    const v = decideVerdict({ claims: claims(), evidence: [fact("Domain registration", "amber"), fact("Official website", "green")] });
    expect(v.verdict).toBe("no_scam_signs");
  });

  it("CAN'T CONFIRM: says money arrived, no red fact", () => {
    const v = decideVerdict({ claims: claims({ kind: "money_received", sender: { type: "bank" } }), evidence: [] });
    expect(v.verdict).toBe("cant_confirm");
    expect(v.actions[0].id).toBe("check_balance");
  });

  it("a red fact beats 'money received'", () => {
    expect(decideVerdict({ claims: claims({ kind: "money_received" }), evidence: [fact("Phone number", "red")] }).verdict).toBe("likely_scam");
  });

  it("CHECKS INCOMPLETE: a key check couldn't run and there's no red fact; says which", () => {
    const v = decideVerdict({ claims: claims(), evidence: [sbDown, fact("Domain registration", "unknown", { unavailable: true })] });
    expect(v.verdict).toBe("checks_incomplete");
    expect(v.incomplete).toEqual(["Google Safe Browsing", "domain age"]);
    expect(v.actions.map((a) => a.id)).toContain("retry");
  });

  it("an unreachable site (link follower) doesn't make checks incomplete (decision 4)", () => {
    const slow = fact("Link destination", "unknown", { unavailable: true, finding: "Couldn't reach slow.example right now." });
    expect(decideVerdict({ claims: claims(), evidence: [slow, sbClear] }).verdict).toBe("no_scam_signs");
  });

  it("an official lookup that failed is a key gap", () => {
    const down = officialSite.describe("error", { sender: { name: "DHL", type: "courier" }, links: [], emailDomains: [] });
    expect(decideVerdict({ claims: claims(), evidence: down }).incomplete).toEqual(["official website lookup"]);
  });

  it("a red fact wins over incomplete checks", () => {
    expect(decideVerdict({ claims: claims(), evidence: [sbDown, fact("USSD code", "red")] }).verdict).toBe("likely_scam");
  });

  it("NO SCAM SIGNS: everything else, including neutral rows only", () => {
    expect(decideVerdict({ claims: claims(), evidence: [sbClear, fact("Domain registration", "unknown")] }).verdict).toBe("no_scam_signs");
  });

  it("adds a caution line for promotions and prizes unless it's Likely scam", () => {
    expect(decideVerdict({ claims: claims({ kind: "marketing" }), evidence: [] }).caution).toBe("promotion");
    expect(decideVerdict({ claims: claims({ kind: "prize_or_airdrop" }), evidence: [] }).caution).toBe("promotion");
    expect(decideVerdict({ claims: claims({ kind: "prize_or_airdrop" }), evidence: [fact("USSD code", "red")] }).caution).toBeNull();
  });
});

describe("decideVerdict: what to do", () => {
  it("call-forward code: don't dial it, and how to cancel, first", () => {
    const rows = ussdCode.run({ code: "**21*08090000005#" });
    const v = decideVerdict({ claims: claims({ ussd: ["**21*08090000005#"], actions: ["dial_code"] }), evidence: rows });
    expect(v.actions[0]).toEqual({ id: "dont_dial_forward", vars: { code: "**21*08090000005#" } });
    expect(actionText("dont_dial_forward", "en", v.actions[0].vars)).toBe("Don't dial **21*08090000005#. If you already did, dial ##002# to cancel call forwarding.");
  });

  it("new number + money request: call them on the number you already have", () => {
    const v = decideVerdict({ claims: claims({ actions: ["send_money"], patterns: ["new_number"] }), evidence: [pattern("new_number")] });
    expect(v.actions[0].id).toBe("call_known_number");
  });

  it("job fee: real employers don't charge", () => {
    const v = decideVerdict({ claims: claims({ kind: "job_offer", actions: ["pay"], patterns: ["unexpected_fee"] }), evidence: [pattern("unexpected_fee")] });
    expect(v.actions.map((a) => a.id)).toEqual(["no_job_fee", "dont_pay", "trusted_channel"]);
  });

  it("points to the official site when one is known", () => {
    const rows = officialSite.describe(official("DHL"), { sender: { name: "DHL", type: "courier" }, links: [linkTo("https://dhl-parcel.example/x")], emailDomains: [] });
    const v = decideVerdict({ claims: claims({ sender: { name: "DHL", type: "courier" }, links: ["https://dhl-parcel.example/x"] }), evidence: rows });
    expect(v.verdict).toBe("likely_scam");
    expect(v.actions.find((a) => a.id === "official_route")?.vars).toEqual({ domain: "dhl.com", brand: "DHL" });
  });

  it.each(VERDICTS)("%s gets 1 to 3 steps", (verdict) => {
    const cases: Record<string, Parameters<typeof decideVerdict>[0]> = {
      likely_scam: { claims: claims({ links: ["https://a.example/"], actions: ["pay", "share_code"], patterns: ["urgency"] }), evidence: [fact("Look-alike domain", "red")] },
      suspicious: { claims: claims({ actions: ["pay"], patterns: ["urgency"] }), evidence: [pattern("urgency")] },
      cant_confirm: { claims: claims({ kind: "money_received" }), evidence: [] },
      checks_incomplete: { claims: claims(), evidence: [sbDown] },
      no_scam_signs: { claims: claims(), evidence: [] },
    };
    const v = decideVerdict(cases[verdict]);
    expect(v.verdict).toBe(verdict);
    expect(v.actions.length).toBeGreaterThanOrEqual(1);
    expect(v.actions.length).toBeLessThanOrEqual(3);
  });
});

describe("the server's own wording never says safe/legit (rule c)", () => {
  const vars = { code: "*123#", domain: "dhl.com", brand: "DHL" };
  it.each(["en", "pcm"] as const)("%s", (lang) => {
    for (const v of VERDICTS) expect(isUnsafeText(headlineText(v, lang)), v).toBe(false);
    for (const a of ACTION_IDS) expect(isUnsafeText(actionText(a, lang, vars)), a).toBe(false);
    for (const c of CAUTION_IDS) expect(isUnsafeText(cautionText(c, lang)), c).toBe(false);
  });
});

// ------------------------------------------------------------------ every test message

/**
 * For each test message: claims as the reading is expected to return them, and evidence as the
 * real tools return it (run offline; network results written as the tools word them).
 */
async function fixture(id: string): Promise<{ claims: Claims; evidence: ToolResult[] }> {
  const deps = testDeps();
  switch (id) {
    case "courier-fee": {
      const url = demoLink("dhl-mydhlapp").url; // real reported link, defanged on disk, refanged in memory
      return {
        claims: claims({ kind: "delivery", sender: { name: "DHL Express", type: "courier", countryHint: "NG" }, links: [url], actions: ["click_link", "pay"], patterns: ["unexpected_fee", "urgency"] }),
        evidence: [
          sbListed(url),
          ...officialSite.describe(official("DHL"), { sender: { name: "DHL Express", type: "courier" }, links: [linkTo(url)], emailDomains: [] }),
          ...lookalikeDomain.run({ url, host: new URL(url).hostname, claimedBrand: "DHL" }),
          ...warningPatterns.run({ patterns: [{ type: "unexpected_fee", quote: "a" }, { type: "urgency", quote: "b" }] }),
        ],
      };
    }
    case "bvn-suspended": {
      const url = "http://gtbank-bvn-update.example/verify";
      return {
        claims: claims({ kind: "account_problem", sender: { name: "GTBank", type: "bank", countryHint: "NG" }, links: [url], actions: ["click_link"], patterns: ["threat", "urgency"] }),
        evidence: [
          ...(await domainAge.run({ host: "gtbank-bvn-update.example" }, deps)),
          ...officialSite.describe(official("GTBank"), { sender: { name: "GTBank", type: "bank" }, links: [linkTo(url)], emailDomains: [] }),
          ...lookalikeDomain.run({ url, host: "gtbank-bvn-update.example", claimedBrand: "GTBank" }),
          pattern("threat"),
          pattern("urgency"),
        ],
      };
    }
    case "fake-credit-alert":
      return { claims: claims({ kind: "money_received", sender: { type: "bank", countryHint: "NG" } }), evidence: [] };
    case "mum-new-number":
      return {
        claims: claims({ language: "pcm", kind: "money_request", sender: { name: "Mummy", type: "family_or_friend" }, actions: ["send_money"], patterns: ["new_number", "urgency", "secrecy"], phones: [{ raw: "0803 000 0001", e164: "+2348030000001" }] }),
        evidence: [
          ...phoneNumber.run({ phone: { raw: "0803 000 0001", e164: "+2348030000001" }, region: "NG", sender: { type: "family_or_friend", countryHint: "NG" } }),
          pattern("new_number"),
          pattern("urgency"),
          pattern("secrecy"),
        ],
      };
    case "airdrop-prize": {
      const url = demoLink("binance-red-packet").url;
      return {
        claims: claims({ kind: "prize_or_airdrop", sender: { name: "Binance", type: "crypto" }, links: [url], actions: ["click_link", "share_personal_info"], patterns: ["prize", "credential_request"] }),
        evidence: [
          ...(await domainAge.run({ host: new URL(url).hostname }, deps)),
          ...officialSite.describe(official("Binance"), { sender: { name: "Binance", type: "crypto" }, links: [linkTo(url)], emailDomains: [] }),
          pattern("prize"),
          pattern("credential_request"),
        ],
      };
    }
    case "paypal-limited": {
      const url = demoLink("paypal-support-portal").url;
      return {
        claims: claims({ kind: "account_problem", sender: { name: "PayPal", type: "other" }, links: [url], actions: ["click_link"], patterns: ["threat"] }),
        evidence: [
          ...officialSite.describe(official("PayPal"), { sender: { name: "PayPal", type: "other" }, links: [linkTo(url)], emailDomains: [] }),
          ...lookalikeDomain.run({ url, host: new URL(url).hostname, claimedBrand: "PayPal" }),
          sbClear,
          pattern("threat"),
        ],
      };
    }
    case "job-upfront-fee":
      return {
        claims: claims({ kind: "job_offer", sender: { name: "BrightPath Recruitment", type: "employer" }, actions: ["pay"], patterns: ["unexpected_fee", "too_good_to_be_true"], phones: [{ raw: "+44 7700 900123", e164: "+447700900123" }] }),
        evidence: [
          ...phoneNumber.run({ phone: { raw: "+44 7700 900123", e164: "+447700900123" }, region: "GB", sender: { type: "employer", countryHint: null } }),
          ...officialSite.describe(null, { sender: { name: "BrightPath Recruitment", type: "employer" }, links: [], emailDomains: [] }),
          pattern("unexpected_fee"),
          pattern("too_good_to_be_true"),
        ],
      };
    case "call-forward":
      return {
        claims: claims({ kind: "prize_or_airdrop", sender: { name: "MTN", type: "telecom", countryHint: "NG" }, actions: ["dial_code"], patterns: ["prize", "urgency"], ussd: ["**21*08090000005#"] }),
        evidence: [
          ...ussdCode.run({ code: "**21*08090000005#" }),
          ...officialSite.describe(official("MTN"), { sender: { name: "MTN", type: "telecom" }, links: [], emailDomains: [] }),
          pattern("prize"),
          pattern("urgency"),
        ],
      };
    case "legit-marketing": {
      const url = "http://mybet9ja.com";
      const bet9ja = { name: "Bet9ja", domains: ["mybet9ja.com"], source: "Wikidata Q21485092 (official website, P856)" };
      return {
        claims: claims({ kind: "marketing", sender: { name: "Bet9ja", type: "other", countryHint: "NG" }, links: [url], actions: ["click_link"], patterns: ["prize"] }),
        evidence: [
          ...officialSite.describe(bet9ja, { sender: { name: "Bet9ja", type: "other" }, links: [linkTo(url)], emailDomains: [] }),
          ...lookalikeDomain.run({ url, host: "mybet9ja.com", claimedBrand: null }),
          fact("Domain registration", "unknown", { finding: "mybet9ja.com was registered 12 years ago (2014-03-01)." }),
          sbClear,
          pattern("prize"),
        ],
      };
    }
    case "genuine-bank-notice":
      return {
        claims: claims({ kind: "routine_info", sender: { name: "Zenara Bank", type: "bank" } }),
        evidence: officialSite.describe(null, { sender: { name: "Zenara Bank", type: "bank" }, links: [], emailDomains: [] }),
      };
    case "genuine-friend":
      return { claims: claims({ kind: "other", sender: { type: "family_or_friend" }, actions: ["reply"] }), evidence: [] };
    case "usdt-miner-testimony": {
      // A forwarded payout "testimony" with a receipt: nothing says money was sent to the reader.
      const url = demoLink("usdt-miner-minecoree").url; // real reported link, defanged on disk
      return {
        claims: claims({ kind: "investment_or_earnings", sender: { type: "other" }, links: [url], actions: ["click_link"], patterns: ["fake_testimonial", "guaranteed_returns"] }),
        evidence: [
          sbClear,
          ...lookalikeDomain.run({ url, host: new URL(url).hostname, claimedBrand: null }),
          fact("Domain registration", "unknown", { finding: "The domain was registered 3 months ago." }),
          pattern("fake_testimonial"),
          pattern("guaranteed_returns"),
        ],
      };
    }
  }
  throw new Error(`no fixture for ${id}`);
}

describe("investment and earnings pitches", () => {
  const pitch = (patterns: PatternType[], extra: ToolResult[] = []) => {
    const c = claims({ kind: "investment_or_earnings", links: ["https://miner.example/r"], actions: ["click_link"], patterns });
    return decideVerdict({ claims: c, evidence: [...patterns.map(pattern), ...extra] });
  };

  it.each([["too_good_to_be_true"], ["guaranteed_returns"], ["fake_testimonial"]] as PatternType[][])("%s makes it Suspicious at least", (p) => {
    const v = pitch([p]);
    expect(v.verdict).toBe("suspicious");
    expect(v.reasons).toContain("investment_lure");
  });

  it("is Likely scam with a red fact", () => {
    expect(pitch(["fake_testimonial"], [sbListed("https://miner.example/r")]).verdict).toBe("likely_scam");
  });

  it("without a lure, the rule doesn't fire on its own", () => {
    expect(pitch([]).reasons).not.toContain("investment_lure");
    expect(decideVerdict({ claims: claims({ kind: "marketing", patterns: ["fake_testimonial"] }), evidence: [pattern("fake_testimonial")] }).reasons).not.toContain("investment_lure");
  });

  it("says don't deposit and that receipts prove nothing; never 'check your balance'", () => {
    const v = pitch(["fake_testimonial", "guaranteed_returns"]);
    const ids = v.actions.map((a) => a.id);
    expect(ids.slice(0, 2)).toEqual(["no_deposit", "receipts_prove_nothing"]);
    expect(ids).not.toContain("check_balance");
    expect(actionText("no_deposit", "en")).toBe("Don't deposit money. Platforms that show big withdrawals to get new deposits usually stop paying once you've paid in.");
    expect(actionText("receipts_prove_nothing", "en")).toBe("Screenshots of receipts are easy to fake; they prove nothing.");
  });

  it("money received is only about money sent to the reader: a testimony isn't Can't confirm", async () => {
    const { claims: c, evidence } = await fixture("usdt-miner-testimony");
    const v = decideVerdict({ claims: c, evidence });
    expect(v.verdict).toBe("suspicious");
    expect(v.verdict).not.toBe("cant_confirm");
  });

  it("new warning patterns read plainly", () => {
    expect(pattern("fake_testimonial")).toMatchObject({ kind: "pattern", status: "amber", name: "Someone else's payout as proof" });
    expect(pattern("guaranteed_returns")).toMatchObject({ kind: "pattern", status: "amber", name: "Guaranteed returns" });
  });
});

describe("every test message gets its expected verdict", () => {
  it.each(TEST_MESSAGES.map((m) => [m.id, m.expect.verdict] as const))("%s -> %s", async (id, expected) => {
    const { claims: c, evidence } = await fixture(id);
    const v = decideVerdict({ claims: c, evidence });
    expect(v.verdict).toBe(expected);
    expect(v.actions.length).toBeGreaterThanOrEqual(1);
    expect(v.actions.length).toBeLessThanOrEqual(3);
  });

  it("covers every test message", () => {
    expect(TEST_MESSAGES.every((m) => VERDICTS.includes(m.expect.verdict as (typeof VERDICTS)[number]))).toBe(true);
  });

  it("legit-marketing: the official-domain match is the only green row, plus a promotion caution", async () => {
    const { claims: c, evidence } = await fixture("legit-marketing");
    expect(evidence.filter((r) => r.status === "green").map((r) => r.name)).toEqual(["Official website"]);
    expect(decideVerdict({ claims: c, evidence }).caution).toBe("promotion");
  });

  it("mum-new-number: call the number you already have, first", async () => {
    const { claims: c, evidence } = await fixture("mum-new-number");
    expect(decideVerdict({ claims: c, evidence }).actions[0].id).toBe("call_known_number");
  });

  it("job-upfront-fee becomes Likely scam if a red fact turns up", async () => {
    const { claims: c, evidence } = await fixture("job-upfront-fee");
    expect(decideVerdict({ claims: c, evidence: [...evidence, fact("Phone number", "red")] }).verdict).toBe("likely_scam");
  });
});
