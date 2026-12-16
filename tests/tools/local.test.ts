import { describe, expect, it } from "vitest";
import type { Claims } from "@/lib/extract/types";
import { run as phone } from "@/lib/tools/phoneNumber";
import { analyzeUssd, run as ussd } from "@/lib/tools/ussdCode";
import { run as patterns } from "@/lib/tools/warningPatterns";
import { runChecks, sortEvidence } from "@/lib/tools/checks";
import { isToolResult, type ToolResult } from "@/lib/tools/types";
import { fakeHttp, ok, testDeps } from "./helpers";

const p = (raw: string) => ({ raw, e164: null });

describe("phone check (libphonenumber max)", () => {
  it("knows a Nigerian mobile number", () => {
    const [r] = phone({ phone: p("0809 000 0005"), region: "NG" });
    expect(r).toMatchObject({ kind: "fact", status: "unknown" });
    expect(r.finding).toBe("0809 000 0005 is a valid Nigeria mobile number.");
    expect(r.evidence).toBe("+2348090000005 · NG · MOBILE");
  });

  it("knows a Nigerian landline", () => {
    // A number in a fixed-line range, in libphonenumber's example style. Never dialled.
    const [r] = phone({ phone: p("0201 804 0123"), region: "NG" });
    expect(r.finding).toMatch(/valid Nigeria landline number/);
  });

  it("flags an invalid number as a fact", () => {
    const [r] = phone({ phone: p("+44 7700 900123"), region: "NG" });
    expect(r).toMatchObject({ kind: "fact", status: "amber" });
    expect(r.finding).toMatch(/isn't a valid/);
  });

  it("calls a bank giving a personal mobile a pattern, not a fact", () => {
    const rows = phone({ phone: p("08090000005"), region: "NG", sender: { type: "bank", countryHint: "NG" } });
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ kind: "pattern", status: "amber" });
    expect(rows[1].finding).toMatch(/claims to be from a bank but gives a personal mobile number/);
  });

  it("doesn't flag a landline from a bank, or a friend's mobile", () => {
    expect(phone({ phone: p("02018040123"), region: "NG", sender: { type: "bank", countryHint: "NG" } }).filter((r) => r.kind === "pattern")).toEqual([]);
    expect(phone({ phone: p("08090000005"), region: "NG", sender: { type: "family_or_friend", countryHint: "NG" } })).toHaveLength(1);
  });

  it("notes a number from another country than the message", () => {
    const rows = phone({ phone: p("+44 20 7946 0000"), region: "NG", sender: { type: "courier", countryHint: "NG" } });
    expect(rows.find((r) => r.kind === "pattern")?.finding).toMatch(/aimed at Nigeria, but the number is from United Kingdom/);
  });
});

describe("USSD check", () => {
  it.each([
    ["**21*08090000005#", "all your calls"],
    ["*21*08090000005#", "all your calls"],
    ["**61*+2348090000005#", "your calls when you don't answer"],
    ["**62*08090000005#", "your calls when your phone is off or unreachable"],
    ["**67*08090000005#", "your calls when you're busy"],
    ["**21*08090000005*11#", "all your calls"],
  ])("%s forwarding to a number is a red FACT", (code, what) => {
    const [r] = ussd({ code });
    expect(r).toMatchObject({ kind: "fact", status: "red", name: "USSD code" });
    expect(r.finding).toContain(`forwards ${what} to`);
    expect(r.finding).toContain("Scammers use this to take over WhatsApp and bank verification calls.");
  });

  it("treats switching forwarding off or checking it as harmless", () => {
    expect(analyzeUssd("##21#").kind).toBe("forward_off");
    expect(analyzeUssd("#21#").kind).toBe("forward_off");
    expect(analyzeUssd("*#21#").kind).toBe("forward_status");
    expect(ussd({ code: "##002#" })[0].status).toBe("unknown");
  });

  it("calls forwarding without a number amber", () => {
    expect(ussd({ code: "*21#" })[0].status).toBe("amber");
  });

  it.each(["*123#", "*400*2#", "*555*1*2#", "*999#", "*894*1000#"])("%s (brand-free) is a neutral service-code fact", (code) => {
    const rows = ussd({ code });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: "fact", status: "unknown" });
    expect(rows[0].finding).toBe(`${code} is a USSD service code: dialling it sends a request to your network or a service on it. It isn't a call-forwarding code.`);
  });

  it("adds a pattern for a money request with an account number inside a code", () => {
    const rows = ussd({ code: "*737*2*5000*0123456789#", requestsMoney: true });
    expect(rows[1]).toMatchObject({ kind: "pattern", status: "amber" });
  });
});

describe("warning patterns", () => {
  it("are patterns quoting the exact text, never facts", () => {
    const rows = patterns({
      patterns: [
        { type: "urgency", quote: "within 12 hours" },
        { type: "credential_request", quote: "send the OTP" },
      ],
    });
    expect(rows.every((r) => r.kind === "pattern")).toBe(true);
    expect(rows.map((r) => r.name)).toEqual(["Urgency", "Asks for codes or passwords"]);
    expect(rows[0].evidence).toBe("“within 12 hours”");
    expect(rows.map((r) => r.status)).toEqual(["amber", "red"]);
  });

  it("describes a prize plainly, without claiming the reader didn't enter", () => {
    const [r] = patterns({ patterns: [{ type: "prize", quote: "You have won" }] });
    expect(r.finding).toBe("It offers a prize or reward.");
  });
});

const claims = (over: Partial<Claims> = {}): Claims => ({
  language: "en",
  channelGuess: "sms",
  claimKind: null,
  claimedSender: { name: null, type: "unknown", countryHint: null },
  links: [],
  phoneNumbers: [],
  ussdCodes: [],
  emails: [],
  amounts: [],
  requestedActions: [],
  patterns: [],
  ...over,
});

describe("runChecks (Phase 2 orchestration)", () => {
  it("runs the link tools and sorts strongest first", async () => {
    const http = fakeHttp({ "https://www.dhl.com/": ok() });
    const rows = await runChecks(
      claims({
        claimedSender: { name: "DHL", type: "courier", countryHint: "NG" },
        links: [{ raw: "https://www.dhl.com/", url: "https://www.dhl.com/", host: "www.dhl.com", obfuscated: false, source: "regex" }],
        ussdCodes: [{ raw: "**21*08090000005#", code: "**21*08090000005#", source: "regex" }],
        patterns: [{ type: "urgency", quote: "now" }],
      }),
      { deps: testDeps({ http }) },
    );
    expect(rows.every(isToolResult)).toBe(true);
    expect(rows[0]).toMatchObject({ name: "USSD code", status: "red" });
    expect(rows.find((r) => r.name === "Official website")?.status).toBe("green");
    const order = { red: 0, amber: 1, green: 2, unknown: 3 };
    for (let i = 1; i < rows.length; i++) expect(order[rows[i].status]).toBeGreaterThanOrEqual(order[rows[i - 1].status]);
  });

  it("uses a stored, dated snapshot when a demo link can't be reached", async () => {
    const stored: ToolResult = { name: "Link destination", kind: "fact", status: "red", finding: "Stored.", evidence: "", source: "s", checkedAt: "2026-12-15T22:40:11Z" };
    const rows = await runChecks(
      claims({ links: [{ raw: "https://gone.example/", url: "https://gone.example/", host: "gone.example", obfuscated: false, source: "regex" }] }),
      { deps: testDeps(), snapshotFor: (u) => (u === "https://gone.example/" ? [stored] : null) },
    );
    expect(rows).toEqual([stored]);
  });

  it("never crashes or goes red when the network is down", async () => {
    const rows = await runChecks(
      claims({ links: [{ raw: "dhl-track.com", url: "dhl-track.com", host: "dhl-track.com", obfuscated: false, source: "regex" }] }),
      { deps: testDeps({ deadline: Date.now() + 50 }) },
    );
    expect(rows.length).toBeGreaterThan(0);
    // The only red allowed offline is the look-alike, which needs no network.
    for (const r of rows.filter((x) => x.status === "red")) expect(r.name).toBe("Look-alike domain");
  });

  it("puts facts before patterns at the same strength", () => {
    const f: ToolResult = { name: "a", kind: "fact", status: "amber", finding: "f", evidence: "", source: "s" };
    const pat: ToolResult = { ...f, kind: "pattern", finding: "p" };
    expect(sortEvidence([pat, f])).toEqual([f, pat]);
  });
});
