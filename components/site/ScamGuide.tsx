"use client";

import { ArrowRight, Check, OctagonAlert } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { cx } from "@/lib/cx";
import { SCAM_TAGS, SCAMS, type ScamTag } from "@/lib/content/scams";
import { Chip } from "@/components/ui";

export interface GuideExample {
  /** The test message, links defanged, for display only. */
  text: string;
  /** The stored result's verdict label, e.g. "Likely scam". */
  verdict: string | null;
  tone: "red" | "amber" | "unknown";
}

/** The eight scams with filter chips. Content is pure data (lib/content/scams.ts). */
export function ScamGuide({ examples }: { examples: Record<string, GuideExample> }) {
  const [tag, setTag] = useState<ScamTag | null>(null);
  const shown = SCAMS.filter((s) => !tag || s.tags.includes(tag));

  return (
    <>
      <div role="group" aria-label="Filter scams" className="mt-10 flex flex-wrap gap-2">
        {[null, ...SCAM_TAGS].map((t) => (
          <Chip
            key={t ?? "all"}
            aria-pressed={tag === t}
            onClick={() => setTag(t)}
            className={cx(tag === t && "border-text-2 bg-raised text-text")}
          >
            {t ?? "All"}
          </Chip>
        ))}
      </div>
      <p role="status" className="mt-4 font-mono text-label uppercase text-subtle">
        {shown.length === SCAMS.length ? `All ${SCAMS.length} scams` : `${shown.length} of ${SCAMS.length} · ${tag}`}
      </p>

      <nav aria-label="Scams on this page" className="mt-8 border-y border-hairline py-4">
        <ul className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-4">
          {shown.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`} className="flex min-h-11 items-center gap-3 text-[0.9375rem] text-muted transition-colors duration-150 hover:text-text">
                <span className="font-mono text-label text-subtle">{String(SCAMS.indexOf(s) + 1).padStart(2, "0")}</span>
                {s.title}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <ol className="mt-14 space-y-6 sm:mt-16">
        {shown.map((s) => {
          const ex = examples[s.exampleId];
          return (
            <li key={s.id} id={s.id} className="scroll-mt-28">
              <article aria-labelledby={`${s.id}-title`} className="rounded-panel border border-hairline bg-surface p-6 sm:p-10">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <span className="font-mono text-label text-subtle">{String(SCAMS.indexOf(s) + 1).padStart(2, "0")}</span>
                  {s.tags.map((t) => (
                    <span key={t} className="font-mono text-[0.6875rem] uppercase tracking-label text-subtle">
                      · {t}
                    </span>
                  ))}
                </div>
                <h2 id={`${s.id}-title`} className="mt-4 text-[1.75rem] font-semibold leading-tight tracking-heading text-balance sm:text-[2.25rem]">
                  {s.title}
                </h2>
                <p className="mt-3 max-w-[44rem] text-lg leading-relaxed text-muted text-pretty">{s.summary}</p>

                <div className="mt-8 grid gap-8 lg:grid-cols-3 lg:gap-10">
                  <div>
                    <h3 className="font-mono text-label uppercase text-subtle">How it works</h3>
                    <ul className="mt-3 space-y-2 text-base leading-relaxed text-text-2">
                      {s.how.map((h) => (
                        <li key={h}>{h}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h3 className="font-mono text-label uppercase text-subtle">Red flags</h3>
                    <ul className="mt-3 space-y-2.5">
                      {s.redFlags.map((f) => (
                        <li key={f} className="flex items-start gap-2.5 text-base leading-snug text-text-2">
                          <OctagonAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-red-text" strokeWidth={2} />
                          {f}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h3 className="font-mono text-label uppercase text-subtle">What to do</h3>
                    <ol className="mt-3 space-y-2.5">
                      {s.whatToDo.map((w, i) => (
                        <li key={w} className="flex items-start gap-2.5 text-base leading-snug text-text-2">
                          <span className="font-mono text-label leading-[1.6] text-subtle">{String(i + 1).padStart(2, "0")}</span>
                          {w}
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>

                {ex && (
                  <div className="mt-8 rounded-card border border-border bg-surface-2 p-4 sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="font-mono text-label uppercase text-subtle">Example message</p>
                      {ex.verdict && (
                        <p className="inline-flex items-center gap-2 font-mono text-label uppercase text-muted">
                          <Check aria-hidden className="size-3.5" />
                          Stored result:{" "}
                          <span className={ex.tone === "red" ? "text-red-text" : ex.tone === "amber" ? "text-amber" : "text-text-2"}>{ex.verdict}</span>
                        </p>
                      )}
                    </div>
                    <p className="mt-3 line-clamp-4 font-mono text-detail whitespace-pre-wrap text-text-2 wrap-anywhere">{ex.text}</p>
                    <Link
                      href={`/?example=${s.exampleId}`}
                      className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-text px-4 text-[0.9375rem] font-medium text-bg transition-colors duration-150 hover:bg-text-2"
                    >
                      Try this example
                      <ArrowRight aria-hidden className="size-4" />
                    </Link>
                  </div>
                )}
              </article>
            </li>
          );
        })}
      </ol>
    </>
  );
}
