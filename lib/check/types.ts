import type { ToolResult } from "@/lib/tools/types";

export const VERDICTS = ["likely_scam", "suspicious", "no_red_flags"] as const;
export type Verdict = (typeof VERDICTS)[number];

/** UI wording for each verdict. Never "safe" or "definitely real" (CLAUDE.md rule c). */
export const VERDICT_LABEL: Record<Verdict, string> = {
  likely_scam: "Likely scam",
  suspicious: "Suspicious",
  no_red_flags: "No red flags found",
};

/**
 * A span of the user's message to mark up. `quote` must be an exact substring
 * of the message, so it can be checked and never invented.
 */
export interface Highlight {
  quote: string;
  status: "red" | "amber";
  /** Short reason shown to screen readers and on hover. */
  reason: string;
}

export interface CheckResponse {
  verdict: Verdict;
  /** Plain-language summary in the message's language and register. */
  summary: string;
  /** Steps, in the message's language and register. */
  whatToDo: string[];
  /** BCP-47 / ISO 639 code of the message, e.g. "en", "pcm" (Nigerian Pidgin), "fr". */
  language: string;
  evidence: ToolResult[];
  highlights: Highlight[];
  /** Phase 0 only: true when the response is a fixed sample, not an analysis of the input. */
  mock?: true;
}

export interface CheckError {
  error: string;
}
