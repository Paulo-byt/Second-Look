import { toolResult, type ToolResult } from "@/lib/tools/types";
import type { Highlight, Verdict } from "./types";

/**
 * Design specimen for /styleguide ONLY. Never returned by the API.
 *
 * The link uses the reserved `.example` TLD (RFC 2606): it can never be registered,
 * so "doesn't exist" is a true finding, not invented evidence (CLAUDE.md rule g).
 * Never open it.
 */
export const SAMPLE_MESSAGE =
  "FINAL NOTICE: Your parcel is on hold because of an unpaid customs fee of $1.99. Pay within 24 hours or it will be returned to sender: https://parcel-redelivery-fee.example/pay?id=88213";

const SAMPLE_DOMAIN = "parcel-redelivery-fee.example";

export const SPECIMEN: {
  verdict: Verdict;
  headline: string;
  whatToDo: string[];
  highlights: Highlight[];
  evidence: ToolResult[];
} = {
  verdict: "likely_scam",
  headline:
    "This looks like a fake delivery-fee text. Its link leads to a website that doesn't exist, and it pushes you to pay fast.",
  whatToDo: [
    "Don't open the link or enter any details on it.",
    "Don't pay or send money because of this message.",
    "If you already clicked, paid or shared details, call your bank or the company now on a number you trust.",
  ],
  highlights: [
    { quote: "FINAL NOTICE", status: "amber", reason: "Pressure wording" },
    { quote: "unpaid customs fee of $1.99", status: "red", reason: "Small fee to release a parcel" },
    { quote: "within 24 hours", status: "amber", reason: "Deadline to rush you" },
    {
      quote: "https://parcel-redelivery-fee.example/pay?id=88213",
      status: "red",
      reason: "Link to a website that doesn't exist",
    },
  ],
  evidence: [
    toolResult({
      name: "Link destination",
      kind: "fact",
      status: "red",
      finding: "The link points to a website that doesn't exist.",
      evidence: `${SAMPLE_DOMAIN} · no DNS record (NXDOMAIN)`,
      source: "DNS lookup, headers only, page never loaded",
    }),
    toolResult({
      name: "Domain registration",
      kind: "fact",
      status: "red",
      finding: "No registry has a record of this domain, so it can't belong to a real courier.",
      evidence: `RDAP · no record for ${SAMPLE_DOMAIN}`,
      source: "RDAP registry lookup",
    }),
    toolResult({
      name: "Unexpected fee",
      kind: "pattern",
      status: "amber",
      finding: "It asks for a fee to release a parcel, unlock an account, claim a prize or start a job. Scams often start this way.",
      evidence: "“unpaid customs fee of $1.99”",
      source: "Second Look warning patterns",
    }),
    toolResult({
      name: "Urgency",
      kind: "pattern",
      status: "amber",
      finding: "Uses a deadline and “final notice” wording to rush you.",
      evidence: "“FINAL NOTICE” · “within 24 hours”",
      source: "Second Look warning patterns",
    }),
    toolResult({
      name: "Google Safe Browsing",
      kind: "fact",
      status: "unknown",
      finding: "Not on Google's lists of dangerous sites. New scam sites often aren't listed yet.",
      evidence: "0 matches · 1 URL checked",
      source: "Google Safe Browsing API v4",
    }),
  ],
};
