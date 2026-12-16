import type { Extraction } from "@/lib/extract/types";
import type { ToolResult } from "@/lib/tools/types";
import type { CheckResponse } from "./types";

/**
 * Phase 2 response: the real reading of the message plus real evidence from the tools.
 * Verdict, summary and advice stay empty until the agent exists (Phase 3). Nothing is invented.
 */
export function toCheckResponse(x: Extraction, evidence: ToolResult[] = []): CheckResponse {
  return {
    verdict: null,
    summary: null,
    whatToDo: [],
    language: x.claims.language,
    evidence,
    highlights: x.highlights,
    message: { text: x.messageText, source: x.source },
    claims: x.claims,
    aiStatus: x.aiStatus,
  };
}
