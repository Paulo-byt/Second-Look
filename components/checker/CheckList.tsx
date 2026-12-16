import { ChevronDown } from "lucide-react";
import { checkState } from "@/lib/check/choreo";
import { CHECK_TOOL_LABEL, type CheckStats, type EvidenceItem, type TraceEntry } from "@/lib/check/types";
import type { Stage } from "@/lib/check/view";
import { brand } from "@/lib/brand";
import { cx } from "@/lib/cx";
import { Skeleton, StatusIcon, Tag } from "@/components/ui";

const SEVERITY = { red: 0, amber: 1, green: 2, unknown: 3 } as const;

function strongest(entry: TraceEntry, byId: Map<string, EvidenceItem>): EvidenceItem | null {
  const rows = (entry.evidenceIds ?? []).map((id) => byId.get(id)).filter((r): r is EvidenceItem => !!r);
  return rows.sort((a, b) => SEVERITY[a.status] - SEVERITY[b.status])[0] ?? null;
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`;

const STATE_TEXT = { pending: "Waiting", running: "Checking", done: "Done" } as const;

/**
 * The agent's checklist: each check with why it ran ("Agent chose: ..." or "Always checked"),
 * ticking through as the stream arrives: pending (hollow) -> running (subtle shimmer) -> its
 * result icon. Pass `stage` while streaming; without it, checks in `doneIds` are done and the
 * rest pending. No spinners.
 */
export function CheckList({
  entries,
  doneIds,
  evidence,
  compact,
  stage,
}: {
  entries: TraceEntry[];
  doneIds: readonly string[];
  evidence: readonly EvidenceItem[];
  compact?: boolean;
  stage?: Stage;
}) {
  const byId = new Map(evidence.map((e) => [e.id, e]));
  return (
    <ol className={cx(compact ? "divide-y divide-hairline" : "space-y-2.5")}>
      {entries.map((entry, i) => {
        const state = checkState(entry, { stage: stage ?? "reading", doneIds: [...doneIds], complete: false });
        const finished = state === "done";
        const top = finished ? strongest(entry, byId) : null;
        return (
          <li
            key={entry.id}
            className={cx(
              "flex gap-3.5",
              compact ? "py-4 first:pt-1 last:pb-1" : "animate-rise rounded-card border border-hairline bg-surface p-4 sm:p-5",
            )}
            style={compact ? undefined : { animationDelay: `${i * 80}ms` }}
          >
            <span className="mt-[3px] flex size-4.5 shrink-0 items-center justify-center" data-state={state}>
              {state === "done" ? (
                <StatusIcon status={top?.status ?? "unknown"} unavailable={entry.unavailable} className="animate-tick" />
              ) : state === "running" ? (
                <span aria-hidden className="shimmer size-3 rounded-full border border-border-strong" />
              ) : (
                <span aria-hidden className="size-3 rounded-full border-[1.5px] border-border-strong" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-3">
                <p className="font-medium text-text">{CHECK_TOOL_LABEL[entry.tool]}</p>
                <p className="shrink-0 font-mono text-[0.75rem] tabular-nums text-subtle">
                  {finished ? (entry.ms !== undefined ? seconds(entry.ms) : "Done") : state === "running" ? "Checking" : "Waiting"}
                  {finished && <span className="sr-only"> ({STATE_TEXT[state]})</span>}
                </p>
              </div>
              <p className="mt-1 font-mono text-detail text-muted wrap-anywhere">{entry.target}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {entry.always && <Tag tone="outline">Always checked</Tag>}
                {entry.round === 2 && <Tag tone="outline">Follow-up</Tag>}
                {entry.reason && (
                  <p className="text-[0.9375rem] leading-snug text-muted">
                    <span className="text-subtle">Agent chose: </span>
                    {entry.reason}
                  </p>
                )}
              </div>
              {finished ? (
                top && <p className="mt-2 animate-rise text-[0.9375rem] leading-snug text-text-2">{top.finding}</p>
              ) : state === "running" ? (
                <Skeleton className="mt-3 h-3.5 w-3/5 rounded-full" />
              ) : (
                <span aria-hidden className="mt-3 block h-3.5 w-3/5 rounded-full bg-surface-2" />
              )}
              {finished && entry.unavailable && <p className="mt-1 font-mono text-[0.75rem] text-subtle">Couldn&apos;t run fully</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** "How Second Look checked this": the agent trace, collapsed by default. */
export function CheckTrace({
  entries,
  evidence,
  stats,
  mode,
  quickReason,
}: {
  entries: TraceEntry[];
  evidence: readonly EvidenceItem[];
  stats: CheckStats | null;
  mode: "agent" | "quick" | null;
  quickReason?: "busy" | "limit" | null;
}) {
  const agentPicked = entries.filter((e) => e.reason).length;
  return (
    <details className="group rounded-card border border-hairline bg-surface">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 rounded-card px-4 py-3 sm:px-5 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block font-medium text-text">How {brand.name} checked this</span>
          {stats && (
            <span className="mt-0.5 block font-mono text-[0.75rem] text-subtle">
              {stats.checks} check{stats.checks === 1 ? "" : "s"} · {stats.toolRounds} round{stats.toolRounds === 1 ? "" : "s"} ·{" "}
              {stats.geminiCalls} AI call{stats.geminiCalls === 1 ? "" : "s"} · {seconds(stats.ms)}
            </span>
          )}
        </span>
        <ChevronDown aria-hidden className="size-4.5 shrink-0 text-muted transition-transform duration-200 ease-out-soft group-open:rotate-180" />
      </summary>
      <div className="border-t border-hairline px-4 pt-4 pb-4 sm:px-5">
        <p className="text-base text-muted">
          {mode === "quick"
            ? `${quickReason === "limit" ? "Today's free AI limit is reached" : "The AI was busy"}, so a fixed set of checks ran. The verdict comes from fixed rules applied to the evidence.`
            : `An AI agent chose ${agentPicked ? `${agentPicked} extra check${agentPicked === 1 ? "" : "s"}` : "no extra checks"} on top of the ones that always run. The verdict comes from fixed rules applied to the evidence, never from the AI.`}
        </p>
        <div className="mt-3">
          <CheckList entries={entries} doneIds={entries.map((e) => e.id)} evidence={evidence} compact />
        </div>
      </div>
    </details>
  );
}
