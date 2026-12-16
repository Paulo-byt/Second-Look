import { useId } from "react";
import { CircleDashed, CircleQuestionMark, Info, OctagonAlert, SearchCheck, TriangleAlert, Zap } from "lucide-react";
import { VERDICT_LABEL, type Verdict } from "@/lib/check/types";
import { stepText } from "@/lib/check/view";
import type { ToolStatus } from "@/lib/tools/types";
import { cx } from "@/lib/cx";
import { Tag } from "./Chip";
import { Eyebrow } from "./Eyebrow";
import { Skeleton } from "./Skeleton";
import { statusStyles } from "./status";

/**
 * Colour comes from the status tokens. Green is kept for "matches the official website" on
 * evidence rows, so "No scam signs found" and "Checks incomplete" stay neutral: neither is a
 * promise (rule c).
 */
const config: Record<Verdict, { status: ToolStatus; Icon: typeof OctagonAlert }> = {
  likely_scam: { status: "red", Icon: OctagonAlert },
  suspicious: { status: "amber", Icon: TriangleAlert },
  cant_confirm: { status: "amber", Icon: CircleQuestionMark },
  checks_incomplete: { status: "unknown", Icon: CircleDashed },
  no_scam_signs: { status: "unknown", Icon: SearchCheck },
};

const NOT_A_GUARANTEE: Partial<Record<Verdict, string>> = {
  no_scam_signs: "No scam signs isn't a guarantee. If anything feels off, contact them through a channel you already trust.",
  checks_incomplete: "Some checks couldn't run, so this isn't the full picture.",
};

/**
 * The verdict (decided by code), a one-line headline (the AI's, validated, or the template),
 * and 1–3 "What to do" steps as cards. `headline: null` shows a shimmer while it's written.
 */
export function VerdictBanner({
  verdict,
  headline,
  whatToDo,
  caution,
  incomplete = [],
  quick,
  lang,
  checkedAt,
  still,
  className,
}: {
  verdict: Verdict;
  headline: string | null;
  whatToDo: string[];
  caution?: string | null;
  incomplete?: string[];
  /** A fixed set of checks ran because the AI was busy, or today's free AI limit is reached. */
  quick?: false | "busy" | "limit";
  /** Language of headline, steps and caution (model- or template-written). */
  lang?: string;
  /** Stored example: when it was checked. */
  checkedAt?: string | null;
  /** No landing animation (static specimens). By default the verdict lands like a stamp. */
  still?: boolean;
  className?: string;
}) {
  const labelId = useId();
  const { status, Icon } = config[verdict];
  const s = statusStyles[status];
  const langAttr = lang && lang !== "und" ? lang : undefined;

  return (
    <section
      aria-labelledby={labelId}
      className={cx("rounded-card-lg border p-5 shadow-hero sm:p-8", !still && "animate-stamp", s.tint, className)}
    >
      <div className="flex flex-col gap-5 sm:flex-row sm:gap-6">
        <Icon aria-hidden className={cx("size-8 shrink-0 sm:mt-1", s.text)} strokeWidth={1.75} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Eyebrow className="text-muted">Verdict</Eyebrow>
            {quick && (
              <Tag tone="outline" className="h-auto min-h-6 py-0.5 whitespace-normal">
                <Zap aria-hidden className="size-3 shrink-0" />
                {quick === "limit" ? "Quick check: the AI is out for today" : "Quick check: the AI was busy"}
              </Tag>
            )}
            {checkedAt && (
              <Tag tone="outline" className="h-auto min-h-6 py-0.5 whitespace-normal">
                <span className="sr-only">Stored example, checked on </span>
                <span aria-hidden>Example · </span>
                {formatDay(checkedAt)}
              </Tag>
            )}
          </div>
          <h2 id={labelId} className={cx("mt-2 text-[2.25rem] font-semibold leading-none tracking-display text-balance sm:text-[3.25rem]", s.text)}>
            {VERDICT_LABEL[verdict]}
          </h2>
          {headline === null ? (
            <div aria-hidden className="mt-5 max-w-[60ch] space-y-2.5">
              <Skeleton className="h-4 w-full rounded-full" />
              <Skeleton className="h-4 w-2/3 rounded-full" />
            </div>
          ) : (
            <p lang={langAttr} className="mt-4 max-w-[60ch] text-lg leading-relaxed text-text-2">
              {headline}
            </p>
          )}
          {incomplete.length > 0 && verdict !== "likely_scam" && (
            <p className="mt-4 text-base text-text-2">
              Couldn&apos;t run: {incomplete.join(", ")}. Try again in a minute.
            </p>
          )}
          {NOT_A_GUARANTEE[verdict] && <p className="mt-4 text-base text-muted">{NOT_A_GUARANTEE[verdict]}</p>}
        </div>
      </div>

      {(whatToDo.length > 0 || caution) && (
        <div className="mt-7 border-t border-hairline pt-6 sm:mt-8">
          <h3 className="font-mono text-label uppercase text-muted">What to do</h3>
          {whatToDo.length > 0 && (
            <ol lang={langAttr} className={cx("mt-4 grid gap-3", whatToDo.length > 1 && "md:grid-cols-2", whatToDo.length > 2 && "lg:grid-cols-3")}>
              {whatToDo.map((step, i) => (
                <li key={i} className="flex gap-3.5 rounded-card border border-border bg-surface p-4 sm:p-5">
                  <span aria-hidden className="font-mono text-label leading-[1.6] text-subtle">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="text-base leading-snug text-text">{stepText(step)}</span>
                </li>
              ))}
            </ol>
          )}
          {caution && (
            <p lang={langAttr} className="mt-4 flex items-start gap-2.5 text-base text-text-2">
              <Info aria-hidden className="mt-1 size-4 shrink-0 text-muted" />
              {caution}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function formatDay(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(d);
}
