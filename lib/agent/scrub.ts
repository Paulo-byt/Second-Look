import type { CheckEvent, CheckResponse, EvidenceItem, TraceEntry } from "@/lib/check/types";
import { scrubLinks } from "@/lib/net/url";

/**
 * The last step before anything leaves the server: tracking and referral parameters
 * ("?c=…", "utm_*", "ref=") come out of every link shown in evidence, the trace, the
 * explanation and the steps. They can identify the person who received the message.
 * The checks themselves use the full link; this is display only.
 * Not touched: the message text, its highlights and quotes (they must stay exact substrings of
 * what the person pasted, which is theirs), and the extracted claims (the page shows their
 * links through displayRawLink()).
 */
const s = scrubLinks;

export function scrubTrace(e: TraceEntry): TraceEntry {
  return { ...e, target: s(e.target), ...(e.reason ? { reason: s(e.reason) } : {}) };
}

export function scrubRow(r: EvidenceItem): EvidenceItem {
  return { ...r, finding: s(r.finding), evidence: s(r.evidence) };
}

export function scrubResult(r: CheckResponse): CheckResponse {
  return {
    ...r,
    explanation: { ...r.explanation, headline: s(r.explanation.headline), bullets: r.explanation.bullets.map((b) => ({ ...b, text: s(b.text) })) },
    whatToDo: r.whatToDo.map(s),
    caution: r.caution === null ? null : s(r.caution),
    evidence: r.evidence.map(scrubRow),
    trace: r.trace.map(scrubTrace),
  };
}

export function scrubEvent(e: CheckEvent): CheckEvent {
  switch (e.type) {
    case "plan":
      return { ...e, checks: e.checks.map(scrubTrace) };
    case "check":
      return { ...e, entry: scrubTrace(e.entry), rows: e.rows.map(scrubRow) };
    case "verdict":
      return { ...e, whatToDo: e.whatToDo.map(s), caution: e.caution === null ? null : s(e.caution) };
    case "result":
      return { ...e, result: scrubResult(e.result) };
    default:
      return e;
  }
}
