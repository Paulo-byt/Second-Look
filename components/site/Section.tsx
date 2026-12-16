import type { ReactNode } from "react";
import { cx } from "@/lib/cx";
import { Eyebrow } from "@/components/ui";

/** One serif-italic accent phrase (at most one per heading). */
export const accent = (s: string) => <em className="font-serif font-normal tracking-serif">{s}</em>;

/**
 * Section heading: eyebrow, then a headline. With `dim`, a two-tone headline: a bright first
 * line and a muted second line that finish one statement (used on 2–3 key sections only).
 */
export function SectionHead({
  id,
  eyebrow,
  children,
  dim,
  lede,
  center,
  className,
}: {
  id: string;
  eyebrow?: string;
  children: ReactNode;
  dim?: ReactNode;
  lede?: ReactNode;
  center?: boolean;
  className?: string;
}) {
  return (
    <div className={cx("max-w-[46rem]", center && "mx-auto text-center text-balance", className)}>
      {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
      <h2 id={id} className={cx("text-[2.125rem] font-semibold leading-[1.05] tracking-heading text-balance sm:text-[2.875rem]", eyebrow && "mt-4")}>
        {children}
        {dim && (
          <>
            {" "}
            <span className="block text-muted">{dim}</span>
          </>
        )}
      </h2>
      {lede && <p className="mt-5 text-lg leading-relaxed text-muted text-pretty">{lede}</p>}
    </div>
  );
}

/** Page section with the system's spacing: ~80px apart on mobile, ~144px on desktop. */
export function Section({ id, labelledBy, className, children }: { id?: string; labelledBy: string; className?: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={labelledBy} className={cx("mx-auto mt-20 w-full max-w-page scroll-mt-24 px-5 sm:mt-32 sm:px-8 lg:mt-36", className)}>
      {children}
    </section>
  );
}
