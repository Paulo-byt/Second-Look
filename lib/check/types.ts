import type { Claims } from "@/lib/extract/types";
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
 * A span of the message to mark up. `quote` must be an exact substring of
 * `message.text`; the server drops any that aren't, so none can be invented.
 */
export interface Highlight {
  quote: string;
  status: "red" | "amber";
  /** Short plain-English reason, shown on hover and read to screen readers. */
  reason: string;
  /** Optional: the tool id (lib/tools) of the evidence row this belongs to, e.g. "link-follower". */
  evidenceRef?: string;
}

export interface CheckResponse {
  /** null until the agent exists (Phase 3). Never invented. */
  verdict: Verdict | null;
  /** Plain-language summary in the message's language and register. null until Phase 3. */
  summary: string | null;
  /** Steps, in the message's language and register. Empty until Phase 3. */
  whatToDo: string[];
  /** ISO 639 code of the message, e.g. "en", "pcm" (Nigerian Pidgin). "und" if unknown. */
  language: string;
  /** Tool results, strongest first. Stored demo results carry `checkedAt`. */
  evidence: ToolResult[];
  highlights: Highlight[];
  /** The text the highlights refer to, and where it came from. */
  message: { text: string; source: "text" | "screenshot" | "text+screenshot" };
  /** What the message claims and asks for. */
  claims: Claims;
  /** "busy": the AI was unavailable, so claims come from pattern matching only. */
  aiStatus: "ok" | "busy";
}

export interface CheckError {
  error: string;
}
