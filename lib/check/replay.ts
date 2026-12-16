import type { CheckEvent, CheckResponse, TraceEntry } from "./types";

/**
 * The event sequence for a stored result (built-in example chips), in the same order a live
 * check streams them, so the page shows the same checklist resolving row by row.
 */
export function replayEvents(result: CheckResponse): CheckEvent[] {
  const events: CheckEvent[] = [
    { type: "stage", stage: "reading" },
    {
      type: "reading",
      message: result.message,
      highlights: result.highlights,
      claims: result.claims,
      language: result.language,
      aiStatus: result.aiStatus,
    },
  ];
  const byId = new Map(result.evidence.map((e) => [e.id, e]));
  const sent = new Set<string>();
  for (const round of [1, 2] as const) {
    const entries = result.trace.filter((t) => t.round === round);
    if (!entries.length) continue;
    if (round === 1 && result.mode === "agent") events.push({ type: "stage", stage: "planning" });
    // The checklist as planned: no results yet.
    const pending = entries.map(
      (e): TraceEntry => ({ id: e.id, tool: e.tool, target: e.target, round: e.round, always: e.always, ...(e.reason ? { reason: e.reason } : {}) }),
    );
    events.push({ type: "plan", round, mode: result.mode, checks: pending });
    events.push({ type: "stage", stage: round === 1 ? "checking" : "following_up" });
    for (const entry of entries) {
      const rows = (entry.evidenceIds ?? []).filter((id) => !sent.has(id) && byId.has(id)).map((id) => byId.get(id)!);
      rows.forEach((r) => sent.add(r.id));
      events.push({ type: "check", entry, rows });
    }
  }
  events.push({ type: "stage", stage: "deciding" });
  events.push({ type: "verdict", verdict: result.verdict, whatToDo: result.whatToDo, caution: result.caution, incomplete: result.incomplete });
  if (result.explanation.source === "ai") events.push({ type: "stage", stage: "explaining" });
  events.push({ type: "result", result });
  return events;
}

/** A stored example replays in about this long, so the whole "second look" is always seen. */
export const REPLAY_TOTAL_MS = 3000;

/**
 * Pause before sending each replayed event: the stored check plays back compressed to ~3 s
 * with the same choreography as a live one (the scan sweep while it's read, each check ticking
 * through, the verdict last). The page animates whatever arrives; it never waits on this.
 */
export function replaySchedule(events: readonly CheckEvent[]): number[] {
  const checks = events.filter((e) => e.type === "check").length;
  const fixed: Record<string, number> = {
    reading: 1200, // the scan line's single sweep (app/globals.css --animate-scan) fits in here
    planning: 150,
    plan: 250,
    checking: 200,
    following_up: 200,
    deciding: 150,
    verdict: 200,
    explaining: 150,
    result: 250,
  };
  const key = (e: CheckEvent) => (e.type === "stage" ? (e.stage === "reading" ? "start" : e.stage) : e.type);
  const base = events.reduce((sum, e) => sum + (fixed[key(e)] ?? 0), 0);
  const perCheck = checks ? Math.min(700, Math.max(90, Math.round((REPLAY_TOTAL_MS - base) / checks))) : 0;
  // A message with few or no checks still lands its verdict at about the same time.
  const spare = Math.max(0, Math.min(1200, REPLAY_TOTAL_MS - base - perCheck * checks));
  return events.map((e) => (e.type === "check" ? perCheck : (fixed[key(e)] ?? 0) + (key(e) === "deciding" ? spare : 0)));
}
