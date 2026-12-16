import { ArrowRight, ChevronDown } from "lucide-react";
import Link from "next/link";
import type { FaqItem } from "@/lib/content/faq";

/**
 * Accessible accordion: native <details>/<summary> (keyboard and screen readers for free).
 * With `anchors`, each item has its id so /faq#<id> deep-links to it (FaqDeepLink opens it).
 * With `linkTo`, each answer links to the full page.
 */
export function FaqList({ items, anchors, linkTo }: { items: readonly FaqItem[]; anchors?: boolean; linkTo?: string }) {
  return (
    <div className="divide-y divide-hairline border-y border-hairline">
      {items.map((q) => (
        <details key={q.id} id={anchors ? q.id : undefined} className="group scroll-mt-28">
          <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-4 text-left [&::-webkit-details-marker]:hidden">
            <h3 className="text-[1.0625rem] font-medium leading-snug text-text sm:text-lg">{q.question}</h3>
            <ChevronDown aria-hidden className="size-4.5 shrink-0 text-muted transition-transform duration-200 ease-out-soft group-open:rotate-180" />
          </summary>
          <div className="max-w-[46rem] space-y-3 pb-6 text-base leading-relaxed text-muted">
            {q.answer.map((p) => (
              <p key={p}>{p}</p>
            ))}
            {(q.link || linkTo) && (
              <p className="pt-1">
                <QuietLink href={q.link?.href ?? `${linkTo}#${q.id}`}>{q.link?.label ?? "Read on the FAQ page"}</QuietLink>
              </p>
            )}
          </div>
        </details>
      ))}
    </div>
  );
}

function QuietLink({ href, children }: { href: string; children: string }) {
  const external = /^https?:/.test(href);
  const cls = "inline-flex min-h-11 items-center gap-1.5 text-text-2 underline decoration-border-strong underline-offset-4 hover:text-text";
  return external ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>
      {children}
      <ArrowRight aria-hidden className="size-3.5" />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  ) : (
    <Link href={href} className={cls}>
      {children}
      <ArrowRight aria-hidden className="size-3.5" />
    </Link>
  );
}
