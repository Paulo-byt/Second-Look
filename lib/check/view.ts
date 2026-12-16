import type { Claims } from "@/lib/extract/types";
import type { CheckEvent, CheckResponse, CheckStats, EvidenceItem, Explanation, Highlight, TraceEntry, Verdict } from "./types";

/**
 * What the page shows while a check streams in, built from CheckEvents by a pure reducer
 * (client-safe: no server imports). The final `result` event replaces everything with the
 * complete response, so the finished page never depends on how the stream arrived.
 */
/**
 * One "What to do" step without any list marker the model may have added ("1.", "2)", "-", "•"):
 * every surface numbers the steps itself, so they never show "1. 1. Don't pay".
 */
export function stepText(step: string): string {
  return step.replace(/^\s*(?:\(?\d{1,2}[.):]|[-*•–—])\s*/u, "").trim();
}

export type Stage = Extract<CheckEvent, { type: "stage" }>["stage"];

export interface CheckView {
  stage: Stage;
  message: CheckResponse["message"] | null;
  highlights: Highlight[];
  claims: Claims | null;
  language: string;
  aiStatus: CheckResponse["aiStatus"];
  mode: CheckResponse["mode"] | null;
  quickReason: CheckResponse["quickReason"] | null;
  trace: TraceEntry[];
  /** Trace entry ids whose check has finished. */
  doneIds: string[];
  /** Rows as they land (unsorted until the result). */
  evidence: EvidenceItem[];
  verdict: { verdict: Verdict; whatToDo: string[]; caution: string | null; incomplete: string[] } | null;
  explanation: Explanation | null;
  stats: CheckStats | null;
  checkedAt: string | null;
  /** The final result has arrived. */
  complete: boolean;
}

export const EMPTY_VIEW: CheckView = {
  stage: "reading",
  message: null,
  highlights: [],
  claims: null,
  language: "und",
  aiStatus: "ok",
  mode: null,
  quickReason: null,
  trace: [],
  doneIds: [],
  evidence: [],
  verdict: null,
  explanation: null,
  stats: null,
  checkedAt: null,
  complete: false,
};

export function viewFromResult(r: CheckResponse): CheckView {
  return {
    stage: "explaining",
    message: r.message,
    highlights: r.highlights,
    claims: r.claims,
    language: r.language,
    aiStatus: r.aiStatus,
    mode: r.mode,
    quickReason: r.quickReason ?? null,
    trace: r.trace,
    doneIds: r.trace.map((t) => t.id),
    evidence: r.evidence,
    verdict: { verdict: r.verdict, whatToDo: r.whatToDo, caution: r.caution, incomplete: r.incomplete },
    explanation: r.explanation,
    stats: r.stats,
    checkedAt: r.checkedAt ?? null,
    complete: true,
  };
}

export function applyEvent(view: CheckView, event: CheckEvent): CheckView {
  if (view.complete) return view;
  switch (event.type) {
    case "stage":
      return { ...view, stage: event.stage };
    case "reading":
      return {
        ...view,
        message: event.message,
        highlights: event.highlights,
        claims: event.claims,
        language: event.language,
        aiStatus: event.aiStatus,
      };
    case "plan": {
      const known = new Set(view.trace.map((t) => t.id));
      return { ...view, mode: event.mode, quickReason: event.quickReason ?? view.quickReason, trace: [...view.trace, ...event.checks.filter((c) => !known.has(c.id))] };
    }
    case "check": {
      const have = new Set(view.evidence.map((e) => e.id));
      const trace = view.trace.some((t) => t.id === event.entry.id)
        ? view.trace.map((t) => (t.id === event.entry.id ? event.entry : t))
        : [...view.trace, event.entry];
      return {
        ...view,
        trace,
        doneIds: view.doneIds.includes(event.entry.id) ? view.doneIds : [...view.doneIds, event.entry.id],
        evidence: [...view.evidence, ...event.rows.filter((r) => !have.has(r.id))],
      };
    }
    case "verdict":
      return { ...view, verdict: { verdict: event.verdict, whatToDo: event.whatToDo, caution: event.caution, incomplete: event.incomplete } };
    case "result":
      return viewFromResult(event.result);
    case "error":
      return view;
  }
}

/** Parses an NDJSON chunk stream: returns complete events and the unfinished tail. */
export function parseLines(buffer: string): { events: CheckEvent[]; rest: string } {
  const lines = buffer.split("\n");
  const rest = lines.pop() ?? "";
  const events: CheckEvent[] = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      events.push(JSON.parse(line) as CheckEvent);
    } catch {
      /* a broken line is skipped; the final result still arrives whole */
    }
  }
  return { events, rest };
}
