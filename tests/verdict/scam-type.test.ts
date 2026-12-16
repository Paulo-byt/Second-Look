import { describe, expect, it } from "vitest";
import { templateExplanation } from "@/lib/agent/explain";
import { AGENT_PROMPT_VERSION, buildExplainInput, EXPLAIN_SYSTEM_INSTRUCTION } from "@/lib/agent/prompt";
import { contradictsVerdict, isUnsafeText } from "@/lib/agent/safety";
import { storedExample } from "@/lib/check/example-cache";
import { EXAMPLES } from "@/lib/check/examples";
import type { Claims } from "@/lib/extract/types";
import { headlineText, namedScamType, SCAM_TYPES, scamType } from "@/lib/verdict";

const claims = (over: Partial<Claims>): Pick<Claims, "claimKind" | "patterns" | "claimedSender"> => ({
  claimKind: null,
  patterns: [],
  claimedSender: { name: null, type: "unknown", countryHint: null },
  ...over,
});

describe("scam type", () => {
  it("maps claim kinds to scam types", () => {
    expect(scamType(claims({ claimKind: "investment_or_earnings" }), [])).toBe("fake_investment");
    expect(scamType(claims({ claimKind: "delivery" }), [])).toBe("parcel_fee");
    expect(scamType(claims({ claimKind: "account_problem" }), [])).toBe("account_suspension");
    expect(scamType(claims({ claimKind: "login_or_verify" }), [])).toBe("account_suspension");
    expect(scamType(claims({ claimKind: "job_offer" }), [])).toBe("job_fee");
    expect(scamType(claims({ claimKind: "prize_or_airdrop" }), [])).toBe("fake_prize");
    expect(scamType(claims({ claimKind: "money_received" }), [])).toBe("fake_credit_alert");
    expect(scamType(claims({ claimKind: "money_request", patterns: [{ type: "new_number", quote: "new number" }] }), [])).toBe("new_number");
    expect(scamType(claims({ claimKind: "money_request" }), [])).toBeNull();
    expect(scamType(claims({ claimKind: "marketing" }), [])).toBeNull();
  });

  it("a red call-forwarding code wins over whatever the message dresses it up as", () => {
    const red = { name: "USSD code", kind: "fact" as const, status: "red" as const, finding: "f", evidence: "e", source: "s" };
    expect(scamType(claims({ claimKind: "prize_or_airdrop" }), [red])).toBe("call_forwarding");
  });

  it("is only named when the verdict says something is wrong", () => {
    expect(namedScamType("likely_scam", "parcel_fee")).toBe("parcel_fee");
    expect(namedScamType("suspicious", "fake_investment")).toBe("fake_investment");
    expect(namedScamType("no_scam_signs", "parcel_fee")).toBeNull();
    expect(namedScamType("checks_incomplete", "job_fee")).toBeNull();
    expect(namedScamType("cant_confirm", "fake_credit_alert")).toBe("fake_credit_alert");
    expect(namedScamType("cant_confirm", "parcel_fee")).toBeNull();
  });
});

describe("sharper headlines", () => {
  it("name the scam type (English and Pidgin) and pass the wording checks", () => {
    expect(headlineText("suspicious", "en", "fake_investment")).toBe("This looks like a fake payout used to get you to deposit.");
    for (const type of SCAM_TYPES) {
      for (const verdict of ["likely_scam", "suspicious"] as const) {
        for (const lang of ["en", "pcm"] as const) {
          const h = headlineText(verdict, lang, type);
          expect(isUnsafeText(h), h).toBe(false);
          expect(contradictsVerdict(h, verdict), h).toBe(false);
        }
      }
    }
    // Without a type, or for other verdicts, the generic headline stays.
    expect(headlineText("suspicious", "en")).toBe(headlineText("suspicious", "en", null));
    expect(headlineText("no_scam_signs", "en", "parcel_fee")).toBe(headlineText("no_scam_signs", "en"));
  });

  it("the template explanation uses it; the explainer is told to keep it", () => {
    expect(templateExplanation("suspicious", [], "en", "job_fee").headline).toBe("This looks like a fake job offer that wants you to pay first.");
    expect(EXPLAIN_SYSTEM_INSTRUCTION).toContain("Scam type headline");
    const input = buildExplainInput({
      messageText: "m",
      verdict: "suspicious",
      headline: headlineText("suspicious", "en", "fake_investment"),
      evidence: [],
      whatToDo: [],
      caution: null,
      language: "en",
      nonce: "n0nce",
    });
    expect(JSON.stringify(input)).toContain("Scam type headline: This looks like a fake payout used to get you to deposit.");
    expect(AGENT_PROMPT_VERSION).toBe("agent-v4");
  });

  it("every stored example with a named scam type has a headline that isn't the generic one", () => {
    for (const ex of EXAMPLES) {
      const r = storedExample(ex.id)!;
      const type = namedScamType(r.verdict, scamType(r.claims, r.evidence));
      if (!type || type === "fake_credit_alert") continue;
      expect(r.explanation.headline, ex.id).not.toBe(headlineText(r.verdict, "en"));
      expect(r.explanation.headline, ex.id).not.toMatch(/shows (warning|clear) signs/i);
    }
  });
});
