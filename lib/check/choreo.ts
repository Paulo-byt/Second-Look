import type { EvidenceItem, Highlight, TraceEntry } from "./types";
import type { CheckView, Stage } from "./view";

/**
 * "The second look": what the result shows at each moment of a check, derived ONLY from the
 * streamed events already applied to the view (lib/check/view.ts). Pure and client-safe.
 * Nothing here waits for an animation: the page renders whatever state the stream has reached,
 * and CSS animates the change (or, under prefers-reduced-motion, fades it).
 */

const STAGE_ORDER: readonly Stage[] = ["reading", "planning", "checking", "following_up", "deciding", "explaining"];
const reached = (stage: Stage, target: Stage) => STAGE_ORDER.indexOf(stage) >= STAGE_ORDER.indexOf(target);

/** Same rule the server uses to link a highlight to its rows (lib/agent: quotes overlap). */
export const quotesOverlap = (a: string, b: string) => a.includes(b) || b.includes(a);

export function rowsForHighlight(h: Highlight, evidence: readonly EvidenceItem[]): EvidenceItem[] {
  if (h.evidenceIds?.length) {
    const ids = new Set(h.evidenceIds);
    return evidence.filter((e) => ids.has(e.id));
  }
  return evidence.filter((e) => e.quotes?.some((q) => quotesOverlap(q, h.quote)));
}

/**
 * Which highlighted phrases are lit (status tint + underline). A phrase lights when an evidence
 * row about it has arrived. Phrases no row is about light when the verdict lands, so by the
 * end every phrase the reading found is marked.
 */
export function litHighlights(view: Pick<CheckView, "highlights" | "evidence" | "verdict" | "complete">): boolean[] {
  const all = view.complete || view.verdict !== null;
  return view.highlights.map((h) => all || rowsForHighlight(h, view.evidence).length > 0);
}

export type CheckState = "pending" | "running" | "done";

/**
 * A planned check is pending until its round starts, running until its result arrives, then
 * done. Checks in a round run in parallel, so a round's checks all start together.
 */
export function checkState(entry: TraceEntry, view: Pick<CheckView, "stage" | "doneIds" | "complete">): CheckState {
  if (view.complete || view.doneIds.includes(entry.id)) return "done";
  return reached(view.stage, entry.round === 2 ? "following_up" : "checking") ? "running" : "pending";
}

/** The scan line sweeps the message only while it's being read (no message back yet). */
export const scanning = (view: Pick<CheckView, "message" | "complete">) => !view.message && !view.complete;

/**
 * Stagger for an evidence row as it arrives: rows from the same check slide in 80 ms apart;
 * each check's rows start as soon as they land.
 */
export function arrivalIndex(rowId: string, trace: readonly TraceEntry[]): number {
  for (const t of trace) {
    const i = t.evidenceIds?.indexOf(rowId) ?? -1;
    if (i >= 0) return i;
  }
  return 0;
}
