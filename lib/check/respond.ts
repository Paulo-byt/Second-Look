import type { Extraction } from "@/lib/extract/types";
import type { CheckResponse } from "./types";

/**
 * Phase 1 response: real reading of the message. Verdict, summary, advice and
 * evidence stay empty until the checks exist (Phase 2/3). Nothing is invented.
 */
export function toCheckResponse(x: Extraction): CheckResponse {
  return {
    verdict: null,
    summary: null,
    whatToDo: [],
    language: x.claims.language,
    evidence: [],
    highlights: x.highlights,
    message: { text: x.messageText, source: x.source },
    claims: x.claims,
    aiStatus: x.aiStatus,
  };
}
