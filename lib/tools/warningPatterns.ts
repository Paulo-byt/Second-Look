import type { PatternFind, PatternType } from "@/lib/extract/types";
import { PATTERN_LABEL } from "@/lib/labels";
import { row } from "./deps";
import type { ToolMeta, ToolResult } from "./types";

/**
 * Warning patterns found in the wording (Phase 1 extraction), as evidence rows.
 * Always kind "pattern" (WARNING PATTERN), never a fact; each quotes the exact text.
 */
export const meta: ToolMeta = {
  id: "warning-patterns",
  name: "Warning pattern",
  kind: "pattern",
  source: "Wording of the message",
};

export const PATTERN_FINDING: Record<PatternType, string> = {
  urgency: "It rushes you with a deadline, so you act before you think.",
  secrecy: "It asks you to keep it secret, which stops you checking with someone.",
  new_number: "It says the sender has a new number, a common way to impersonate someone you know.",
  threat: "It threatens a penalty, block or loss if you don't act.",
  prize: "It offers a prize or reward.",
  too_good_to_be_true: "The offer is too good to be true.",
  payment_redirect: "It asks you to pay into a new or unusual account.",
  unexpected_fee: "It asks for a fee to release a parcel, unlock an account, claim a prize or start a job. Scams often start this way.",
  credential_request: "It asks for a code, password, PIN or recovery phrase. Real organisations never ask for these.",
  impersonation: "It presents itself as someone it may not be.",
  fake_testimonial: "It shows someone else's payout or receipt as proof. Screenshots like these are easy to fake.",
  guaranteed_returns: "It promises fixed or guaranteed profits. Real investments can't promise that.",
};

const RED: ReadonlySet<PatternType> = new Set(["credential_request"]);

export function run(input: { patterns: PatternFind[] }): ToolResult[] {
  const seen = new Set<string>();
  const rows: ToolResult[] = [];
  for (const p of input.patterns) {
    const key = `${p.type}|${p.quote}`;
    if (seen.has(key)) continue;
    seen.add(key);
    // Each row is named after its pattern ("Urgency"), next to the WARNING PATTERN label.
    rows.push(row(meta, { name: PATTERN_LABEL[p.type], status: RED.has(p.type) ? "red" : "amber", finding: PATTERN_FINDING[p.type], evidence: `“${p.quote}”` }));
  }
  return rows;
}
