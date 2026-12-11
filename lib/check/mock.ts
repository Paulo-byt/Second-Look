import { toolResult } from "@/lib/tools/types";
import type { CheckResponse } from "./types";

/**
 * Phase 0 sample case. Returned by POST /api/check for every valid input until the
 * agent exists (Phase 1), and always flagged `mock: true` so the UI says so.
 *
 * The link uses the reserved `.example` TLD (RFC 2606): it can never be registered,
 * so "doesn't exist" is a true finding, not invented evidence (CLAUDE.md rule g).
 * Never open it.
 */
export const SAMPLE_MESSAGE =
  "FINAL NOTICE: Your parcel is on hold because of an unpaid customs fee of $1.99. Pay within 24 hours or it will be returned to sender: https://parcel-redelivery-fee.example/pay?id=88213";

const SAMPLE_DOMAIN = "parcel-redelivery-fee.example";

export const MOCK_CHECK_RESPONSE: CheckResponse = {
  verdict: "likely_scam",
  summary:
    "This looks like a fake delivery-fee text. Its link leads to a website that doesn't exist, and it pushes you to pay fast.",
  whatToDo: [
    "Don't tap the link and don't pay anything.",
    "If you're expecting a parcel, check it in the courier's own app, or type their web address yourself.",
    "If you already entered card details, call your bank now on the number printed on your card.",
    "Block the sender and delete the message.",
  ],
  language: "en",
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
      name: "Payment request",
      kind: "pattern",
      status: "red",
      finding: "Asks for a small fee to release a parcel, a common way to collect card details.",
      evidence: "“unpaid customs fee of $1.99”",
      source: "Second Look warning patterns",
    }),
    toolResult({
      name: "Pressure tactics",
      kind: "pattern",
      status: "amber",
      finding: "Uses a deadline and “final notice” wording to rush you.",
      evidence: "“FINAL NOTICE” · “within 24 hours”",
      source: "Second Look warning patterns",
    }),
    toolResult({
      name: "Google Safe Browsing",
      kind: "fact",
      status: "green",
      finding: "Not on Google's lists of dangerous sites. New scam sites often aren't listed yet.",
      evidence: "0 matches · 1 URL checked",
      source: "Google Safe Browsing API v4",
    }),
    toolResult({
      name: "Official website",
      kind: "fact",
      status: "unknown",
      finding: "The message doesn't name a courier, so there's no official site to compare it with.",
      evidence: "brand: not stated",
      source: "Curated list + Wikidata (P856)",
    }),
  ],
  mock: true,
};

/** Example messages for the landing-page chips. No real links, numbers or brands. */
export const EXAMPLE_MESSAGES = [
  { label: "Parcel fee text", text: SAMPLE_MESSAGE },
  {
    label: "Account alert email",
    text: "Your account has been suspended due to unusual activity. Verify your identity now to avoid permanent closure: https://secure-account-verify.example/login",
  },
  {
    label: "WhatsApp job offer",
    text: "Hello! I'm a recruiter. We have a remote job paying $300/day for liking videos. A small registration fee is required. Message me on WhatsApp to start today.",
  },
  {
    label: "Pidgin prize message",
    text: "Congrats! Your line don win ₦250,000 for our anniversary promo. Send your BVN and ATM PIN make we pay you sharp sharp before e expire.",
  },
] as const;
