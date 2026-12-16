import { BadgeCheck, CircleDashed, ScanText, Search, TextSearch } from "lucide-react";
import type { CSSProperties } from "react";
import { evidenceLabel, type EvidenceLabel, type ToolResult } from "@/lib/tools/types";
import { cx } from "@/lib/cx";
import { Tag } from "./Chip";
import { EvidenceValue } from "./EvidenceValue";
import { StatusDot } from "./StatusDot";

const STAGGER_MS = 80;

const LABEL_ICON: Record<EvidenceLabel, typeof BadgeCheck> = {
  "Verified fact": BadgeCheck,
  "Warning pattern": ScanText,
  Checked: Search,
  "Couldn't check": CircleDashed,
};

/** "15 Dec 2026" (UTC, so server and browser agree). */
function formatCheckedAt(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(d);
}

/**
 * One piece of evidence: status dot, label (VERIFIED FACT / WARNING PATTERN for findings,
 * CHECKED / COULDN'T CHECK for neutral rows: evidenceLabel()),
 * finding, mono evidence value, source, a RED FLAG stamp on red rows, "Official match" on
 * green ones, and "Checked on <date>" for stored (snapshot) results. Grey rows carry no stamp:
 * their finding says what happened.
 * Pass `index` to stagger it in. Pass `onShowInMessage` to offer "Show in message" (phrase
 * linking); `active` marks the row you jumped to from a phrase.
 */
export function EvidenceRow({
  result,
  index,
  className,
  id,
  active,
  onShowInMessage,
}: {
  result: ToolResult;
  index?: number;
  className?: string;
  id?: string;
  active?: boolean;
  onShowInMessage?: () => void;
}) {
  const label = evidenceLabel(result);
  const KindIcon = LABEL_ICON[label];
  const animated = index !== undefined;
  const style: CSSProperties | undefined = animated ? { animationDelay: `${index * STAGGER_MS}ms` } : undefined;

  return (
    <article
      id={id}
      tabIndex={id ? -1 : undefined}
      className={cx(
        "scroll-mt-24 rounded-card border bg-surface p-4 outline-none transition-[border-color,background-color] duration-300 ease-out-soft sm:p-5",
        active ? "animate-pulse-ring border-border-strong bg-raised" : "border-hairline",
        animated && !active && "animate-rise",
        className,
      )}
      style={active ? undefined : style}
    >
      <div className="flex gap-3.5">
        <StatusDot status={result.status} className="mt-[5px]" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 font-mono text-label uppercase">
              <span className={cx("inline-flex items-center gap-1.5", label === "Verified fact" ? "text-text-2" : "text-muted")}>
                <KindIcon aria-hidden className="size-3.5" strokeWidth={2} />
                {label}
              </span>
              <span aria-hidden className="text-subtle">
                /
              </span>
              <span className="text-subtle">{result.name}</span>
            </p>
            {result.status === "red" && <Tag tone="red">Red flag</Tag>}
            {result.status === "green" && <Tag tone="green">Official match</Tag>}
          </div>

          <h3 className="mt-2.5 text-base font-medium leading-snug text-text">{result.finding}</h3>

          {result.evidence && (
            <p className="mt-3 rounded-control border border-hairline bg-surface-2 px-3 py-2 font-mono text-detail text-text-2 wrap-anywhere">
              <EvidenceValue name={result.name} evidence={result.evidence} />
            </p>
          )}

          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <p className="font-mono text-[0.75rem] text-subtle">
              <span className="uppercase tracking-label">Source</span>
              <span aria-hidden> · </span>
              <span className="sr-only">: </span>
              {result.source}
              {result.checkedAt && (
                <>
                  <span aria-hidden> · </span>
                  <span className="text-muted">Checked on {formatCheckedAt(result.checkedAt)}</span>
                </>
              )}
            </p>
            {onShowInMessage && (
              <button
                type="button"
                onClick={onShowInMessage}
                aria-label={`Show in message: ${result.name}`}
                className="-mr-2 -mb-2 inline-flex min-h-11 items-center gap-1.5 rounded-button px-2 font-mono text-[0.75rem] uppercase tracking-label text-muted transition-colors duration-150 hover:text-text"
              >
                <TextSearch aria-hidden className="size-3.5" />
                Show in message
              </button>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
