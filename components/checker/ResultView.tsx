import { Info } from "lucide-react";
import type { CSSProperties } from "react";
import type { CheckResponse } from "@/lib/check/types";
import { brand } from "@/lib/brand";
import { SAFE_BROWSING_ADVISORY_URL, SAFE_BROWSING_SOURCE } from "@/lib/tools/attribution";
import type { ToolResult } from "@/lib/tools/types";
import { Card, EvidenceRow, MarkedText, Skeleton, StatusDot, Tag } from "@/components/ui";
import { ClaimsPanel } from "./ClaimsPanel";

const rise = (i: number): CSSProperties => ({ animationDelay: `${i * 80}ms` });

/** The verdict isn't built yet (Phase 3). Clearly a placeholder: no invented verdict. */
function VerdictPlaceholder({ style }: { style?: CSSProperties }) {
  return (
    <Card as="section" aria-labelledby="verdict-heading" variant="inset" className="animate-rise p-5 sm:p-6" style={style}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="verdict-heading" className="text-[1.375rem] font-semibold tracking-heading">
          Verdict
        </h2>
        <Tag tone="outline">Comes next</Tag>
      </div>
      <p className="mt-3 text-base text-muted">
        {brand.name} doesn&apos;t give a verdict yet. Read the evidence below: red rows are the strongest signs, and a
        verified fact was checked against an outside source.
      </p>
    </Card>
  );
}

function count(rows: ToolResult[], kind: ToolResult["kind"]): number {
  return rows.filter((r) => r.kind === kind).length;
}

/** Real tool results, strongest first, staggered in. */
function EvidenceSection({ evidence, aiOk, style }: { evidence: ToolResult[]; aiOk: boolean; style?: CSSProperties }) {
  const facts = count(evidence, "fact");
  const patterns = count(evidence, "pattern");
  const usesSafeBrowsing = evidence.some((r) => r.source === SAFE_BROWSING_SOURCE);

  return (
    <section aria-labelledby="evidence-heading" className="animate-rise" style={style}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-1">
        <h2 id="evidence-heading" className="text-[1.375rem] font-semibold tracking-heading">
          Evidence
        </h2>
        {evidence.length > 0 && (
          <p className="font-mono text-label uppercase text-subtle">
            {facts} verified fact{facts === 1 ? "" : "s"} · {patterns} warning pattern{patterns === 1 ? "" : "s"}
          </p>
        )}
      </div>

      {evidence.length > 0 ? (
        <ol className="mt-4 space-y-3">
          {evidence.map((r, i) => (
            <li key={`${r.name}-${r.finding}`}>
              <EvidenceRow result={r} index={i} />
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-4 rounded-card border border-hairline bg-surface px-4 py-4 text-base text-muted sm:px-5">
          There was nothing to check: no links, phone numbers, codes{aiOk ? " or warning signs" : ""} in this message.
        </p>
      )}

      {usesSafeBrowsing && (
        <p className="mt-4 px-1 text-[0.875rem] text-subtle">
          Advisory provided by Google.{" "}
          <a
            href={SAFE_BROWSING_ADVISORY_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-muted underline decoration-border-strong underline-offset-4 hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text"
          >
            How Safe Browsing works
          </a>
          . Google works to keep this list accurate, but it can&apos;t promise it is complete or always up to date.
        </p>
      )}
    </section>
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

/** The marked-up message, what it claims, the evidence, and (Phase 3) the verdict. */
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

        <div className="space-y-5 sm:space-y-6 [grid-area:checks]">
          <VerdictPlaceholder style={rise(2)} />
          <EvidenceSection evidence={result.evidence} aiOk={aiOk} style={rise(3)} />
        </div>
      </div>

      <p className="flex animate-rise items-start gap-3 px-1 pt-2 text-base text-muted" style={rise(4)}>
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
        <div className="space-y-3">
          <Skeleton className="mb-4 h-5 w-32 rounded-full" />
          {[0, 1, 2].map((i) => (
            <div key={i} className="rounded-card border border-hairline bg-surface p-4 sm:p-5">
              <div className="flex gap-3.5">
                <Skeleton className="mt-1 size-2.5 shrink-0 rounded-full" />
                <div className="min-w-0 flex-1">
                  <Skeleton className="h-3 w-40 rounded-full" />
                  <Skeleton className="mt-3.5 h-4 w-11/12 rounded-full" />
                  <Skeleton className="mt-3 h-9 w-full rounded-control" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
