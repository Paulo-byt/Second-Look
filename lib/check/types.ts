import type { Claims } from "@/lib/extract/types";
import type { ToolResult } from "@/lib/tools/types";

/**
 * Verdicts, decided by code (lib/verdict), never by the model.
 * Never "safe", "legit" or "genuine" (CLAUDE.md rule c).
 */
export const VERDICTS = ["likely_scam", "suspicious", "cant_confirm", "checks_incomplete", "no_scam_signs"] as const;
export type Verdict = (typeof VERDICTS)[number];

export const VERDICT_LABEL: Record<Verdict, string> = {
  likely_scam: "Likely scam",
  suspicious: "Suspicious",
  cant_confirm: "Can't confirm from the message",
  checks_incomplete: "Checks incomplete",
  no_scam_signs: "No scam signs found",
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
  /** Optional: the tool id (lib/tools) of the evidence this belongs to, e.g. "link-follower". */
  evidenceRef?: string;
  /** Ids of the evidence rows this phrase is about (set by the server), for phrase <-> row linking. */
  evidenceIds?: string[];
}

/** An evidence row with a stable id ("e1", "e2", ...) for references from the explanation. */
export type EvidenceItem = ToolResult & {
  id: string;
  /** Exact substrings of the message this row is about (a link, number, code, quote), for phrase <-> row linking. */
  quotes?: string[];
};

/** The tools the agent can call (lib/agent/tools.ts). */
export const CHECK_TOOLS = ["follow_link", "domain_age", "safe_browsing", "lookalike_domain", "official_site", "phone_check", "ussd_check", "warning_patterns"] as const;
export type CheckTool = (typeof CHECK_TOOLS)[number];

/** How each check is named in the checklist and trace. */
export const CHECK_TOOL_LABEL: Record<CheckTool, string> = {
  follow_link: "Where the link goes",
  domain_age: "Domain age",
  safe_browsing: "Google Safe Browsing",
  lookalike_domain: "Look-alike domain",
  official_site: "Official website",
  phone_check: "Phone number",
  ussd_check: "USSD code",
  warning_patterns: "Wording patterns",
};

/** One check in the agent trace ("How Second Look checked this"). */
export interface TraceEntry {
  id: string;
  tool: CheckTool;
  /** What was checked, as shown to the user (tracking parameters removed). */
  target: string;
  /** 1 = first round, 2 = follow-up round. */
  round: 1 | 2;
  /** Always run, whatever the agent picked (guardrail). */
  always: boolean;
  /** The agent's one-line reason, when the agent chose it. */
  reason?: string;
  ms?: number;
  /** Ids of the evidence rows it produced. */
  evidenceIds?: string[];
  /** The check couldn't run (timeout, service down, not configured). */
  unavailable?: boolean;
}

export interface ExplanationBullet {
  text: string;
  /** Evidence row ids ("e1") this bullet is based on. Bullets without valid refs are dropped. */
  evidenceRefs: string[];
}

export interface Explanation {
  headline: string;
  bullets: ExplanationBullet[];
  /** "ai": written by the model and validated; "template": the server's own wording. */
  source: "ai" | "template";
  /** Language of headline, bullets and whatToDo (ISO 639, "pcm" for Nigerian Pidgin). */
  lang: string;
}

export interface CheckStats {
  geminiCalls: number;
  toolRounds: number;
  checks: number;
  ms: number;
}

export interface CheckResponse {
  /** Decided by code from the evidence. */
  verdict: Verdict;
  explanation: Explanation;
  /** 1–3 steps, in the explanation's language. */
  whatToDo: string[];
  /** Extra caution line, e.g. for promotions. */
  caution: string | null;
  /** Checks that couldn't run (plain English), when it matters for the verdict. */
  incomplete: string[];
  /** ISO 639 code of the message, e.g. "en", "pcm" (Nigerian Pidgin). "und" if unknown. */
  language: string;
  /** Tool results, strongest first. Stored results carry `checkedAt`. */
  evidence: EvidenceItem[];
  highlights: Highlight[];
  /** The text the highlights refer to, and where it came from. */
  message: { text: string; source: "text" | "screenshot" | "text+screenshot" };
  /** What the message claims and asks for. */
  claims: Claims;
  /**
   * "busy": the AI was unavailable, so claims come from pattern matching only.
   * "limit": the same, because today's free AI quota is used up on every model.
   */
  aiStatus: "ok" | "busy" | "limit";
  /** "agent": the AI chose checks; "quick": the AI was busy, so a fixed set of checks ran. */
  mode: "agent" | "quick";
  /** With mode "quick": why. "limit" = today's free AI quota is used up. */
  quickReason?: "busy" | "limit";
  trace: TraceEntry[];
  stats: CheckStats;
  /** Set when this whole result was stored (built-in example): when it was checked. */
  checkedAt?: string;
}

/** Streamed progress events (NDJSON, one per line) from POST /api/check. */
export type CheckEvent =
  | { type: "stage"; stage: "reading" | "planning" | "checking" | "following_up" | "deciding" | "explaining" }
  | {
      type: "reading";
      message: CheckResponse["message"];
      highlights: Highlight[];
      claims: Claims;
      language: string;
      aiStatus: CheckResponse["aiStatus"];
    }
  | { type: "plan"; round: 1 | 2; mode: CheckResponse["mode"]; quickReason?: CheckResponse["quickReason"]; checks: TraceEntry[] }
  | { type: "check"; entry: TraceEntry; rows: EvidenceItem[] }
  | { type: "verdict"; verdict: Verdict; whatToDo: string[]; caution: string | null; incomplete: string[] }
  | { type: "result"; result: CheckResponse }
  | { type: "error"; error: string };

export interface CheckError {
  error: string;
  /** "rate_limited": too many checks from one person; try again after `retryAfterSec`. */
  code?: "rate_limited";
  retryAfterSec?: number;
}
