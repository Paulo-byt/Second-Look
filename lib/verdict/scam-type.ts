import type { Verdict } from "@/lib/check/types";
import type { Claims } from "@/lib/extract/types";
import type { ToolResult } from "@/lib/tools/types";

/**
 * The kind of scam a message looks like, inferred by code from what the message claims and what
 * the checks found. Pure and client-safe. It names the scam in the headline, the share card and
 * the scam guide (/scams uses the same ids). It never changes the verdict.
 */
export const SCAM_TYPES = [
  "parcel_fee",
  "account_suspension",
  "fake_credit_alert",
  "new_number",
  "fake_investment",
  "job_fee",
  "fake_prize",
  "call_forwarding",
] as const;
export type ScamType = (typeof SCAM_TYPES)[number];

/** Short names, used on the share card and as the scam guide's titles. */
export const SCAM_TYPE_LABEL: Record<ScamType, string> = {
  parcel_fee: "Parcel redelivery fee",
  account_suspension: "Account or BVN/NIN suspension",
  fake_credit_alert: "Fake credit alert",
  new_number: "“New number” family or friend",
  fake_investment: "Fake investment payouts",
  job_fee: "Job offer with a fee",
  fake_prize: "Prize or airdrop",
  call_forwarding: "Call-forwarding USSD code",
};

export function scamType(claims: Pick<Claims, "claimKind" | "patterns" | "claimedSender">, evidence: readonly ToolResult[]): ScamType | null {
  // A dial code that turns on call forwarding is the scam, whatever the message dresses it up as.
  if (evidence.some((r) => r.name === "USSD code" && r.status === "red")) return "call_forwarding";
  switch (claims.claimKind) {
    case "investment_or_earnings":
      return "fake_investment";
    case "money_received":
      return "fake_credit_alert";
    case "delivery":
      return "parcel_fee";
    case "account_problem":
    case "login_or_verify":
      return "account_suspension";
    case "job_offer":
      return "job_fee";
    case "prize_or_airdrop":
      return "fake_prize";
    case "money_request":
      return claims.patterns.some((p) => p.type === "new_number") || claims.claimedSender.type === "family_or_friend" ? "new_number" : null;
    default:
      return null;
  }
}

/**
 * The scam type worth naming to the reader: only when the verdict says something is wrong
 * (or, for a credit alert, when it can't be confirmed). A "No scam signs found" message is never
 * labelled with a scam type.
 */
export function namedScamType(verdict: Verdict, type: ScamType | null): ScamType | null {
  if (!type) return null;
  if (verdict === "likely_scam" || verdict === "suspicious") return type;
  if (verdict === "cant_confirm" && type === "fake_credit_alert") return type;
  return null;
}
