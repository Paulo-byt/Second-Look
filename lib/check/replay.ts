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

/** Pause before sending a replayed event, so the stored checklist resolves like a live one. */
export function replayDelay(event: CheckEvent): number {
  switch (event.type) {
    case "check":
      return 110;
    case "stage":
      return event.stage === "explaining" ? 300 : 160;
    case "plan":
      return 220;
    default:
      return 60;
  }
}
