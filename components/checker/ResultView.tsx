import { CircleDashed, Info } from "lucide-react";
import type { CSSProperties } from "react";
import type { CheckResponse } from "@/lib/check/types";
import { brand } from "@/lib/brand";
import { tools } from "@/lib/tools";
import { Card, MarkedText, Skeleton, StatusDot, Tag } from "@/components/ui";
import { ClaimsPanel } from "./ClaimsPanel";

const rise = (i: number): CSSProperties => ({ animationDelay: `${i * 80}ms` });

const CHECKS = Object.values(tools).map((t) => t.meta);

/** Shown while the checks (Phase 2/3) don't exist yet. Clearly a placeholder: no fake evidence. */
function ChecksComingNext({ style }: { style?: CSSProperties }) {
  return (
    <Card as="section" aria-labelledby="checks-heading" variant="inset" className="animate-rise p-5 sm:p-7 [grid-area:checks]" style={style}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="checks-heading" className="text-[1.375rem] font-semibold tracking-heading">
          Verdict and evidence
        </h2>
        <Tag tone="outline">Checks come next</Tag>
      </div>
      <p className="mt-3 text-base text-muted">
        Next, {brand.name} will check these claims against outside sources, then give a verdict and what to do. These
        checks aren&apos;t connected yet, so there&apos;s no verdict.
      </p>
      <ul className="mt-5 grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
        {CHECKS.map((c) => (
          <li key={c.id} className="flex items-center gap-2.5 text-base text-text-2">
            <CircleDashed aria-hidden className="size-4 shrink-0 text-subtle" />
            {c.name}
            <span className="sr-only">: not run yet</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function BusyNotice() {
  return (
    <div role="note" className="flex animate-rise items-start gap-3 rounded-card border border-border bg-surface-2 px-4 py-4 sm:px-5">
      <Info aria-hidden className="mt-0.5 size-5 shrink-0 text-muted" />
      <div>
        <p className="font-medium text-text">The AI is busy right now. Here&apos;s what we found without it.</p>
        <p className="mt-1 text-base text-muted">
          Links, numbers, emails and amounts were found by pattern matching. Who it claims to be, what it asks and
          its warning signs need the AI. Try again in a minute.
        </p>
      </div>
    </div>
  );
}

const SOURCE_LABEL = {
  text: "The message",
  screenshot: "Text read from your screenshot",
  "text+screenshot": "Your text and screenshot",
} as const;

/** Phase 1 result: the marked-up message and what it claims. */
export function ResultView({ result }: { result: CheckResponse }) {
  const marks = result.highlights.map((h) => ({ quote: h.quote, tone: h.status, label: h.reason }));
  const aiOk = result.aiStatus === "ok";
  const reds = result.highlights.filter((h) => h.status === "red").length;
  const ambers = result.highlights.length - reds;

  return (
    <div className="space-y-5 sm:space-y-6">
      {!aiOk && <BusyNotice />}

      <div className="grid gap-5 [grid-template-areas:'message'_'claims'_'checks'] sm:gap-6 lg:grid-cols-[minmax(0,6fr)_minmax(0,7fr)] lg:grid-rows-[auto_1fr] lg:items-start lg:[grid-template-areas:'message_claims'_'checks_claims']">
        <Card as="section" aria-labelledby="message-heading" className="animate-rise p-5 sm:p-7 [grid-area:message]" style={rise(0)}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="message-heading" className="text-[1.375rem] font-semibold tracking-heading">
              {SOURCE_LABEL[result.message.source]}
            </h2>
            {result.highlights.length > 0 && (
              <p className="flex items-center gap-4 font-mono text-label uppercase text-subtle">
                {reds > 0 && (
                  <span className="inline-flex items-center gap-2">
                    <StatusDot status="red" className="size-2 ring-2" />
                    {reds} red flag{reds === 1 ? "" : "s"}
                  </span>
                )}
                {ambers > 0 && (
                  <span className="inline-flex items-center gap-2">
                    <StatusDot status="amber" className="size-2 ring-2" />
                    {ambers} warning{ambers === 1 ? "" : "s"}
                  </span>
                )}
              </p>
            )}
          </div>
          {result.message.text ? (
            <div lang={result.language !== "und" ? result.language : undefined}>
              <MarkedText text={result.message.text} marks={marks} className="mt-5" />
            </div>
          ) : (
            <p className="mt-5 text-base text-muted">
              We couldn&apos;t read the screenshot without the AI. Try again in a minute, or paste the message text.
            </p>
          )}
          {aiOk && result.message.text && result.highlights.length === 0 && (
            <p className="mt-5 text-base text-muted">Nothing in the wording stood out. The checks will look further.</p>
          )}
        </Card>

        <ClaimsPanel claims={result.claims} aiOk={aiOk} className="animate-rise [grid-area:claims]" style={rise(1)} />

        <ChecksComingNext style={rise(2)} />
      </div>

      <p className="flex animate-rise items-start gap-3 px-1 pt-2 text-base text-muted" style={rise(3)}>
        <Info aria-hidden className="mt-1 size-4 shrink-0 text-subtle" />
        <span>
          {brand.name} checks what it can and shows you the evidence, but no checker catches every scam. If something
          still feels wrong, contact the organisation using a number or website you already trust.
        </span>
      </p>
    </div>
  );
}

/** Shimmer placeholder in the shape of the result. */
export function ResultSkeleton({ slow }: { slow: boolean }) {
  return (
    <div className="space-y-5 sm:space-y-6">
      <p aria-hidden={!slow} className={slow ? "animate-rise text-base text-muted" : "invisible text-base"}>
        Still reading. The AI is slow right now; this can take up to half a minute.
      </p>
      <div aria-hidden className="grid gap-5 sm:gap-6 lg:grid-cols-[minmax(0,6fr)_minmax(0,7fr)] lg:items-start">
        <Card className="p-5 sm:p-7">
          <Skeleton className="h-5 w-36 rounded-full" />
          <Skeleton className="mt-6 h-4 w-full rounded-full" />
          <Skeleton className="mt-3 h-4 w-11/12 rounded-full" />
          <Skeleton className="mt-3 h-4 w-3/4 rounded-full" />
          <Skeleton className="mt-3 h-4 w-5/6 rounded-full" />
        </Card>
        <Card className="p-5 sm:p-7">
          <Skeleton className="h-5 w-56 rounded-full" />
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="mt-6 grid gap-2 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4">
              <Skeleton className="h-3 w-24 rounded-full" />
              <Skeleton className="h-4 w-3/4 rounded-full" />
            </div>
          ))}
        </Card>
      </div>
    </div>
  );
}
