import { BadgeCheck, ScanText } from "lucide-react";
import type { CSSProperties } from "react";
import type { ToolResult } from "@/lib/tools/types";
import { cx } from "@/lib/cx";
import { Tag } from "./Chip";
import { StatusDot } from "./StatusDot";

const STAGGER_MS = 80;

/** "15 Dec 2026" (UTC, so server and browser agree). */
function formatCheckedAt(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(d);
}

/**
 * One piece of evidence: status dot, kind label (VERIFIED FACT / WARNING PATTERN),
 * finding, mono evidence value, source, a RED FLAG stamp on red rows, and "Checked on <date>"
 * for stored (snapshot) results. Grey rows carry no stamp: their finding says what happened.
 * Pass `index` to stagger it in after the rows before it.
 */
export function EvidenceRow({ result, index, className }: { result: ToolResult; index?: number; className?: string }) {
  const isFact = result.kind === "fact";
  const KindIcon = isFact ? BadgeCheck : ScanText;
  const animated = index !== undefined;
  const style: CSSProperties | undefined = animated ? { animationDelay: `${index * STAGGER_MS}ms` } : undefined;

  return (
    <article
      className={cx(
        "rounded-card border border-hairline bg-surface p-4 sm:p-5",
        animated && "animate-rise",
        className,
      )}
      style={style}
    >
      <div className="flex gap-3.5">
        <StatusDot status={result.status} className="mt-[5px]" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 font-mono text-label uppercase">
              <span className={cx("inline-flex items-center gap-1.5", isFact ? "text-text-2" : "text-muted")}>
                <KindIcon aria-hidden className="size-3.5" strokeWidth={2} />
                {isFact ? "Verified fact" : "Warning pattern"}
              </span>
              <span aria-hidden className="text-subtle">
                /
              </span>
              <span className="text-subtle">{result.name}</span>
            </p>
            {result.status === "red" && <Tag tone="red">Red flag</Tag>}
          </div>

          <h3 className="mt-2.5 text-base font-medium leading-snug text-text">{result.finding}</h3>

          {result.evidence && (
            <p className="mt-3 rounded-control border border-hairline bg-surface-2 px-3 py-2 font-mono text-detail text-text-2 wrap-anywhere">
              {result.evidence}
            </p>
          )}

          <p className="mt-3 font-mono text-[0.75rem] text-subtle">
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
        </div>
      </div>
    </article>
  );
}
