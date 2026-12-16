"use client";

import { ArrowDownRight, ChevronDown, Info, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { EvidenceItem, Explanation } from "@/lib/check/types";
import { arrivalIndex, litHighlights, scanning } from "@/lib/check/choreo";
import type { CheckView, Stage } from "@/lib/check/view";
import { brand } from "@/lib/brand";
import type { Mark } from "@/lib/marks";
import { SAFE_BROWSING_ADVISORY_URL, SAFE_BROWSING_SOURCE } from "@/lib/tools/attribution";
import { evidenceLabel } from "@/lib/tools/types";
import { Button, Card, Eyebrow, EvidenceRow, MarkedText, Skeleton, StatusDot, VerdictBanner } from "@/components/ui";
import { CheckList, CheckTrace } from "./CheckList";
import { ClaimsPanel } from "./ClaimsPanel";
import { WarnSomeone } from "./WarnSomeone";
import { shareCardContent } from "@/lib/share/card";

const rise = (i: number): CSSProperties => ({ animationDelay: `${i * 80}ms` });

const STAGE_TEXT: Record<Stage, string> = {
  reading: "Reading the message",
  planning: "The agent is choosing what to check",
  checking: "Running the checks",
  following_up: "Following up on where a link really goes",
  deciding: "Weighing the evidence",
  explaining: "Writing the explanation",
};

const SOURCE_LABEL = {
  text: "The message",
  screenshot: "Text read from your screenshot",
  "text+screenshot": "Your text and screenshot",
} as const;

/** Before the verdict: what's happening now, so the wait never feels dead. */
function LivePanel({ view, slow }: { view: CheckView; slow: boolean }) {
  const total = view.trace.length;
  const done = view.doneIds.length;
  return (
    <Card as="section" variant="panel" aria-labelledby="live-stage" className="animate-rise p-5 sm:p-8">
      <Eyebrow className="text-muted">Checking</Eyebrow>
      <p id="live-stage" role="status" className="mt-3 text-[1.625rem] font-semibold leading-tight tracking-heading sm:text-[2rem]">
        {STAGE_TEXT[view.stage]}
        <span aria-hidden className="text-subtle">
          …
        </span>
      </p>
      {total > 0 && (view.stage === "checking" || view.stage === "following_up") && (
        <p className="mt-3 font-mono text-label uppercase tabular-nums text-subtle">
          {done} of {total} checks done
        </p>
      )}
      {slow && view.stage === "reading" && (
        <p className="mt-3 animate-rise text-base text-muted">The AI is slow right now; this can take up to half a minute.</p>
      )}
      <div aria-hidden className="mt-6 h-1 overflow-hidden rounded-full bg-hairline">
        <div className="shimmer h-full w-full" />
      </div>
    </Card>
  );
}

/** The AI couldn't read the message: busy for now, or today's free quota is used up. */
function BusyNotice({ limit }: { limit: boolean }) {
  return (
    <div role="note" className="flex animate-rise items-start gap-3 rounded-card border border-border bg-surface-2 px-4 py-4 sm:px-5">
      <Info aria-hidden className="mt-0.5 size-5 shrink-0 text-muted" />
      <div>
        <p className="font-medium text-text">
          {limit
            ? "Today's free AI limit is reached. Here's what we found without it."
            : "The AI is busy right now. Here's what we found without it."}
        </p>
        <p className="mt-1 text-base text-muted">
          Links, numbers, codes and emails were found by pattern matching and checked as usual. Who it claims to be, what it
          asks and its warning signs need the AI.{" "}
          {limit ? "The AI is back after midnight Pacific time; the examples above still work." : "Try again in a minute for a full check."}
        </p>
      </div>
    </div>
  );
}

/** "Why": the explanation's points, each linked to the evidence it's based on. */
function WhySection({ explanation, onJump }: { explanation: Explanation; onJump: (id: string) => void }) {
  if (!explanation.bullets.length) return null;
  // Template bullets are evidence findings, which stay in plain English (rule h).
  const lang = explanation.source === "ai" ? explanation.lang : "en";
  return (
    <section aria-labelledby="why-heading" className="animate-rise">
      <h2 id="why-heading" className="px-1 text-[1.375rem] font-semibold tracking-heading">
        Why
      </h2>
      <ul lang={lang !== "und" ? lang : undefined} className="mt-4 space-y-2">
        {explanation.bullets.map((b, i) => (
          <li key={i}>
            <button
              type="button"
              onClick={() => onJump(b.evidenceRefs[0])}
              className="group flex min-h-11 w-full items-start gap-3 rounded-card border border-hairline bg-surface px-4 py-3.5 text-left transition-colors duration-150 hover:border-border-strong sm:px-5"
            >
              <span className="flex-1 text-base leading-snug text-text-2">{b.text}</span>
              <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 font-mono text-[0.75rem] uppercase tracking-label text-subtle group-hover:text-text">
                Evidence
                <ArrowDownRight aria-hidden className="size-3.5" />
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function EvidenceSection({
  evidence,
  stagger,
  streaming,
  activeId,
  foldOpen,
  setFoldOpen,
  onShowInMessage,
}: {
  evidence: EvidenceItem[];
  /** Per-row stagger index (rows from one check slide in 80 ms apart). */
  stagger: (row: EvidenceItem) => number;
  /** Rows are still arriving: shown in arrival order, the verdict isn't in yet. */
  streaming: boolean;
  activeId: string | null;
  foldOpen: boolean;
  setFoldOpen: (open: boolean) => void;
  onShowInMessage: (row: EvidenceItem) => void;
}) {
  // Red, amber and official-match rows first; neutral rows fold under "Also checked".
  const shown = evidence.filter((r) => r.status !== "unknown");
  const folded = evidence.filter((r) => r.status === "unknown");
  // Counted by the label each row shows: neutral rows are "checked", not verified facts.
  const facts = evidence.filter((r) => evidenceLabel(r) === "Verified fact").length;
  const patterns = evidence.filter((r) => evidenceLabel(r) === "Warning pattern").length;
  const checked = evidence.length - facts - patterns;
  const usesSafeBrowsing = evidence.some((r) => r.source === SAFE_BROWSING_SOURCE);
  const row = (r: EvidenceItem) => (
    <li key={r.id}>
      <EvidenceRow
        id={`ev-${r.id}`}
        result={r}
        index={stagger(r)}
        active={activeId === r.id}
        onShowInMessage={r.quotes?.length ? () => onShowInMessage(r) : undefined}
      />
    </li>
  );

  return (
    <section aria-labelledby="evidence-heading" aria-busy={streaming || undefined}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-1">
        <h2 id="evidence-heading" className="text-[1.375rem] font-semibold tracking-heading">
          Evidence
        </h2>
        {evidence.length > 0 && (
          <p className="font-mono text-label uppercase text-subtle">
            {facts} verified fact{facts === 1 ? "" : "s"} · {patterns} warning pattern{patterns === 1 ? "" : "s"}
            {checked > 0 && ` · ${checked} checked`}
          </p>
        )}
      </div>

      {shown.length > 0 ? (
        <ol className="mt-4 space-y-3">{shown.map(row)}</ol>
      ) : streaming ? (
        <p className="mt-4 rounded-card border border-hairline bg-surface px-4 py-4 text-base text-muted sm:px-5">
          {evidence.length ? "Nothing red, amber or official so far." : "Results appear here as each check finishes."}
        </p>
      ) : (
        <p className="mt-4 rounded-card border border-hairline bg-surface px-4 py-4 text-base text-muted sm:px-5">
          {evidence.length
            ? "Nothing we checked came back red, amber or as an official match. Everything we checked is listed below."
            : "There was nothing to check: no links, phone numbers, codes or warning signs in this message."}
        </p>
      )}

      {folded.length > 0 && (
        <details open={foldOpen} onToggle={(e) => setFoldOpen(e.currentTarget.open)} className="group mt-3">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-card border border-hairline bg-surface px-4 py-3 sm:px-5 [&::-webkit-details-marker]:hidden">
            <span className="flex items-center gap-3">
              <StatusDot status="unknown" />
              <span className="font-medium text-text-2">Also checked ({folded.length})</span>
            </span>
            <span className="flex items-center gap-2 font-mono text-[0.75rem] uppercase tracking-label text-subtle">
              <span className="hidden sm:inline">No signal either way</span>
              <ChevronDown aria-hidden className="size-4.5 text-muted transition-transform duration-200 ease-out-soft group-open:rotate-180" />
            </span>
          </summary>
          <ol className="mt-3 space-y-3">{folded.map(row)}</ol>
        </details>
      )}

      {usesSafeBrowsing && (
        <p className="mt-4 px-1 text-[0.875rem] text-subtle">
          Advisory provided by Google.{" "}
          <a
            href={SAFE_BROWSING_ADVISORY_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-muted underline decoration-border-strong underline-offset-4 hover:text-text"
          >
            How Safe Browsing works
          </a>
          . Google works to keep this list accurate, but it can&apos;t promise it is complete or always up to date.
        </p>
      )}
    </section>
  );
}

/**
 * The message while it's being read: what you pasted (or, for a screenshot, placeholder lines),
 * with a hairline scan sweeping down it once. It is replaced by the marked-up message as soon as
 * the reading comes back; the sweep never holds anything up.
 */
function MessageStage({ pending }: { pending?: { text: string; image: boolean } }) {
  const text = pending?.text.trim();
  return (
    <Card as="section" aria-label="Reading the message" className="p-5 sm:p-7 [grid-area:message]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[1.375rem] font-semibold tracking-heading">{text ? "The message" : "Your screenshot"}</p>
        <p className="font-mono text-label uppercase text-subtle">Reading</p>
      </div>
      <div className="relative mt-5 overflow-hidden">
        {text ? (
          <p className="line-clamp-[12] whitespace-pre-wrap text-lg leading-[1.75] text-text-2 wrap-break-word">{text}</p>
        ) : (
          <div aria-hidden className="space-y-3 py-1">
            <Skeleton className="h-4 w-full rounded-full" />
            <Skeleton className="h-4 w-11/12 rounded-full" />
            <Skeleton className="h-4 w-3/4 rounded-full" />
          </div>
        )}
        {pending?.image && text && <p className="mt-3 font-mono text-[0.75rem] text-subtle">+ a screenshot, read together with the text</p>}
        <span aria-hidden className="scan-line" />
      </div>
    </Card>
  );
}

function ClaimsSkeleton() {
  return (
    <Card aria-hidden className="p-5 sm:p-7 [grid-area:claims]">
      <Skeleton className="h-5 w-56 rounded-full" />
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="mt-6 grid gap-2 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4">
          <Skeleton className="h-3 w-24 rounded-full" />
          <Skeleton className="h-4 w-3/4 rounded-full" />
        </div>
      ))}
    </Card>
  );
}

function ChecklistSkeleton() {
  return (
    <div aria-hidden className="space-y-2.5">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex gap-3.5 rounded-card border border-hairline bg-surface p-4 sm:p-5">
          <Skeleton className="mt-1 size-3 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1">
            <Skeleton className="h-3.5 w-40 rounded-full" />
            <Skeleton className="mt-3 h-3 w-3/5 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * The check, as it streams in and once it's done: verdict banner (or what's happening now),
 * the marked-up message, what it claims, the agent's checklist, then the evidence and the
 * trace. Tap a highlighted phrase to jump to its evidence; tap "Show in message" on a row
 * to see its words in the message.
 */
export function ResultView({
  view,
  slow = false,
  pending,
  onAnother,
}: {
  view: CheckView;
  slow?: boolean;
  /** "Check another message" at the end of a finished result. */
  onAnother?: () => void;
  /** What was submitted, shown as the stage while the message is read. */
  pending?: { text: string; image: boolean };
}) {
  const [activeRow, setActiveRow] = useState<{ id: string; n: number } | null>(null);
  const [activeQuotes, setActiveQuotes] = useState<{ quotes: string[]; n: number } | null>(null);
  const [foldOpen, setFoldOpen] = useState(false);
  // Phrases pulse as they light up while the check streams in; once it has settled, they don't.
  const [calm, setCalm] = useState(false);
  const messageRef = useRef<HTMLDivElement>(null);
  const aiOk = view.aiStatus === "ok";
  const reduce = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    if (!view.complete) return;
    const t = setTimeout(() => setCalm(true), 700);
    return () => clearTimeout(t);
  }, [view.complete]);

  // Jump to a row: open the fold if it's in there, scroll, focus, then let the pulse fade.
  useEffect(() => {
    if (!activeRow) return;
    const el = document.getElementById(`ev-${activeRow.id}`);
    el?.scrollIntoView({ behavior: reduce() ? "auto" : "smooth", block: "center" });
    el?.focus({ preventScroll: true });
    const t = setTimeout(() => setActiveRow(null), 2400);
    return () => clearTimeout(t);
  }, [activeRow]);

  useEffect(() => {
    if (!activeQuotes) return;
    messageRef.current?.scrollIntoView({ behavior: reduce() ? "auto" : "smooth", block: "center" });
    const t = setTimeout(() => setActiveQuotes(null), 2400);
    return () => clearTimeout(t);
  }, [activeQuotes]);

  const jumpTo = (id: string | undefined) => {
    if (!id) return;
    const row = view.evidence.find((e) => e.id === id);
    if (row?.status === "unknown") setFoldOpen(true);
    setActiveRow((prev) => ({ id, n: (prev?.n ?? 0) + 1 }));
  };

  // Pick the strongest linked row to jump to (evidence is sorted strongest first).
  const onPhrase = (mark: Mark) => {
    const ids = new Set(mark.evidenceIds);
    jumpTo(view.evidence.find((e) => ids.has(e.id))?.id);
  };

  const active = activeQuotes?.quotes ?? [];
  const overlaps = (a: string, b: string) => a.includes(b) || b.includes(a);
  const lit = litHighlights(view);
  const marks: Mark[] = view.highlights.map((h, i) => ({
    quote: h.quote,
    tone: h.status,
    label: h.reason,
    evidenceIds: view.complete ? h.evidenceIds : undefined,
    active: active.some((q) => overlaps(q, h.quote)),
    lit: lit[i],
    pulse: !calm,
  }));
  // Words a row is about that no highlight covers: shown as a neutral mark while active.
  for (const q of active) {
    if (!view.highlights.some((h) => overlaps(q, h.quote))) marks.push({ quote: q, tone: "focus", active: true });
  }
  // The share image's content: labels and the link's domain only (lib/share/card.ts).
  const card = useMemo(
    () => (view.complete && view.verdict && view.claims ? shareCardContent({ verdict: view.verdict.verdict, claims: view.claims, evidence: view.evidence }) : null),
    [view.complete, view.verdict, view.claims, view.evidence],
  );
  const reds = view.highlights.filter((h) => h.status === "red").length;
  const ambers = view.highlights.length - reds;
  const lang = view.language !== "und" ? view.language : undefined;
  const headline = view.explanation?.headline ?? null;

  return (
    <div className="space-y-5 sm:space-y-6">
      {!aiOk && view.message && <BusyNotice limit={view.aiStatus === "limit"} />}

      {view.verdict ? (
        <VerdictBanner
          verdict={view.verdict.verdict}
          headline={headline}
          whatToDo={view.verdict.whatToDo}
          caution={view.verdict.caution}
          incomplete={view.verdict.incomplete}
          quick={view.mode === "quick" && view.complete && (view.quickReason ?? "busy")}
          lang={view.explanation?.source === "ai" ? view.explanation.lang : view.language === "pcm" ? "pcm" : "en"}
          checkedAt={view.checkedAt}
        />
      ) : (
        <LivePanel view={view} slow={slow} />
      )}

      <div className="grid gap-5 [grid-template-areas:'message'_'claims'_'checks'] sm:gap-6 lg:grid-cols-[minmax(0,6fr)_minmax(0,7fr)] lg:grid-rows-[auto_1fr] lg:items-start lg:[grid-template-areas:'message_claims'_'checks_claims']">
        {view.message ? (
          <Card as="section" aria-labelledby="message-heading" className="animate-rise scroll-mt-24 p-5 sm:p-7 [grid-area:message]" style={rise(0)}>
            <div ref={messageRef} className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="message-heading" className="text-[1.375rem] font-semibold tracking-heading">
                {SOURCE_LABEL[view.message.source]}
              </h2>
              {view.highlights.length > 0 && view.complete && (
                <p className="flex animate-rise items-center gap-4 font-mono text-label uppercase text-subtle">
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
            {view.message.text ? (
              <div lang={lang}>
                <MarkedText text={view.message.text} marks={marks} onSelect={onPhrase} className="mt-5" />
              </div>
            ) : (
              <p className="mt-5 text-base text-muted">
                We couldn&apos;t read the screenshot without the AI. Try again in a minute, or paste the message text.
              </p>
            )}
            {view.complete && view.highlights.some((h) => h.evidenceIds?.length) && (
              <p className="mt-5 font-mono text-[0.75rem] text-subtle">Tap a highlighted phrase to see its evidence.</p>
            )}
            {aiOk && view.message.text && view.highlights.length === 0 && (
              <p className="mt-5 text-base text-muted">Nothing in the wording stood out. The checks look further.</p>
            )}
          </Card>
        ) : scanning(view) ? (
          <MessageStage pending={pending} />
        ) : null}

        {view.claims ? (
          <ClaimsPanel claims={view.claims} aiOk={aiOk} className="animate-rise [grid-area:claims] lg:sticky lg:top-20" style={rise(1)} />
        ) : (
          <ClaimsSkeleton />
        )}

        {/* Fixed slots: the evidence list keeps its place (and its rows) from the first row to the
            final, sorted result, so nothing re-animates when the check completes. */}
        <div className="space-y-5 sm:space-y-6 [grid-area:checks]">
          {view.complete && view.explanation ? <WhySection explanation={view.explanation} onJump={jumpTo} /> : null}
          {!view.complete ? (
            <section aria-labelledby="checks-heading" aria-busy="true">
              <h2 id="checks-heading" className="px-1 text-[1.375rem] font-semibold tracking-heading">
                {view.mode === "quick" ? "Quick checks" : "The agent's checks"}
              </h2>
              <div className="mt-4">
                {view.trace.length ? (
                  <CheckList entries={view.trace} doneIds={view.doneIds} evidence={view.evidence} stage={view.stage} />
                ) : (
                  <ChecklistSkeleton />
                )}
              </div>
            </section>
          ) : null}
          {view.complete || view.evidence.length > 0 ? (
            <EvidenceSection
              evidence={view.evidence}
              stagger={(r) => arrivalIndex(r.id, view.trace)}
              streaming={!view.complete}
              activeId={activeRow?.id ?? null}
              foldOpen={foldOpen}
              setFoldOpen={setFoldOpen}
              onShowInMessage={(r) => setActiveQuotes((prev) => ({ quotes: r.quotes ?? [], n: (prev?.n ?? 0) + 1 }))}
            />
          ) : null}
          {view.complete && view.trace.length > 0 ? (
            <CheckTrace entries={view.trace} evidence={view.evidence} stats={view.stats} mode={view.mode} quickReason={view.quickReason} />
          ) : null}
        </div>
      </div>

      {card && <WarnSomeone card={card} />}

      {view.complete && (
        <p className="flex animate-rise items-start gap-3 px-1 pt-2 text-base text-muted" style={rise(2)}>
          <Info aria-hidden className="mt-1 size-4 shrink-0 text-subtle" />
          <span>
            {brand.name} checks what it can and shows you the evidence, but no checker catches every scam. If something still
            feels wrong, contact the organisation using a number or website you already trust.
          </span>
        </p>
      )}

      {view.complete && onAnother && (
        <div className="flex animate-rise justify-center border-t border-hairline pt-8 sm:pt-10" style={rise(3)}>
          <Button size="lg" onClick={onAnother} className="w-full sm:w-auto">
            <RotateCcw aria-hidden className="size-4.5" />
            Check another message
          </Button>
        </div>
      )}
    </div>
  );
}
