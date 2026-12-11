import { Info } from "lucide-react";
import type { CheckResponse } from "@/lib/check/types";
import { brand } from "@/lib/brand";
import { Card, EvidenceRow, MarkedText, Skeleton, StatusDot, VerdictBanner } from "@/components/ui";

const rise = (i: number) => ({ animationDelay: `${i * 80}ms` });

/** The full result: verdict, marked-up message, evidence, what to do, disclaimer. */
export function ResultView({ result, message }: { result: CheckResponse; message: string }) {
  const marks = result.highlights.map((h) => ({ quote: h.quote, tone: h.status, label: h.reason }));

  return (
    <div className="space-y-5 sm:space-y-6">
      {result.mock && (
        <p className="flex animate-rise items-start gap-3 rounded-card border border-border bg-surface-2 px-4 py-3.5 text-base text-text-2 sm:items-center">
          <Info aria-hidden className="mt-0.5 size-4.5 shrink-0 text-muted sm:mt-0" />
          <span>
            <span className="font-mono text-label uppercase text-muted">Sample result</span>
            <span aria-hidden className="text-subtle"> · </span>
            The checker isn&apos;t connected yet, so this shows a demo case, not your message.
          </span>
        </p>
      )}

      <div lang={result.language}>
        <VerdictBanner
          verdict={result.verdict}
          summary={result.summary}
          evidence={result.evidence}
          className="animate-rise"
        />
      </div>

      <div className="grid gap-5 sm:gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start">
        <div className="space-y-5 sm:space-y-6">
          <Card as="section" aria-labelledby="message-heading" className="animate-rise p-5 sm:p-7" style={rise(1)}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="message-heading" className="text-[1.375rem] font-semibold tracking-heading">
                The message
              </h2>
              <p className="flex items-center gap-4 font-mono text-label uppercase text-subtle">
                <span className="inline-flex items-center gap-2">
                  <StatusDot status="red" className="size-2 ring-2" />
                  Red flag
                </span>
                <span className="inline-flex items-center gap-2">
                  <StatusDot status="amber" className="size-2 ring-2" />
                  Warning
                </span>
              </p>
            </div>
            <MarkedText text={message} marks={marks} className="mt-5" />
          </Card>

          <Card
            as="section"
            aria-labelledby="todo-heading"
            lang={result.language}
            className="animate-rise p-5 sm:p-7"
            style={rise(2)}
          >
            <h2 id="todo-heading" className="text-[1.375rem] font-semibold tracking-heading">
              What to do now
            </h2>
            <ol className="mt-5 space-y-4">
              {result.whatToDo.map((step, i) => (
                <li key={i} className="flex gap-4 text-base leading-relaxed text-text-2">
                  <span aria-hidden className="pt-[3px] font-mono text-label text-subtle">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <section aria-labelledby="evidence-heading">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2 px-1">
            <h2 id="evidence-heading" className="text-[1.375rem] font-semibold tracking-heading">
              Evidence
            </h2>
            <p className="font-mono text-label uppercase text-subtle">
              {result.evidence.length} checks · plain English
            </p>
          </div>
          <p className="mt-2 px-1 text-base text-muted">
            <span className="text-text-2">Verified facts</span> were checked against an outside source.{" "}
            <span className="text-text-2">Warning patterns</span> come from the wording alone.
          </p>
          <ul className="mt-5 space-y-3">
            {result.evidence.map((e, i) => (
              <li key={`${e.name}-${i}`}>
                <EvidenceRow result={e} index={i + 1} />
              </li>
            ))}
          </ul>
        </section>
      </div>

      <p className="flex animate-rise items-start gap-3 px-1 pt-2 text-base text-muted" style={rise(result.evidence.length + 1)}>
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
export function ResultSkeleton() {
  return (
    <div className="space-y-5 sm:space-y-6" aria-hidden>
      <div className="rounded-card-lg border border-hairline bg-surface p-5 sm:p-8">
        <Skeleton className="h-3 w-20 rounded-full" />
        <Skeleton className="mt-4 h-10 w-56 rounded-control sm:h-12 sm:w-72" />
        <Skeleton className="mt-5 h-4 w-full max-w-[36rem] rounded-full" />
        <Skeleton className="mt-3 h-4 w-4/5 max-w-[28rem] rounded-full" />
      </div>
      <div className="grid gap-5 sm:gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start">
        <Card className="p-5 sm:p-7">
          <Skeleton className="h-5 w-36 rounded-full" />
          <Skeleton className="mt-6 h-4 w-full rounded-full" />
          <Skeleton className="mt-3 h-4 w-11/12 rounded-full" />
          <Skeleton className="mt-3 h-4 w-3/4 rounded-full" />
        </Card>
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Card key={i} className="flex gap-3.5 p-4 sm:p-5">
              <Skeleton className="mt-1 size-2.5 shrink-0 rounded-full" />
              <div className="flex-1">
                <Skeleton className="h-3 w-40 rounded-full" />
                <Skeleton className="mt-3.5 h-4 w-11/12 rounded-full" />
                <Skeleton className="mt-3.5 h-9 w-full rounded-control" />
              </div>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
