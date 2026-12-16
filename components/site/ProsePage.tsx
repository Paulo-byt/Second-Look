import type { ReactNode } from "react";
import { Eyebrow } from "@/components/ui";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";

/** A short plain-English page: eyebrow, title, lede, then sections of prose. */
export function ProsePage({ eyebrow, title, lede, children }: { eyebrow: string; title: ReactNode; lede: string; children: ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto w-full max-w-[48rem] px-5 pt-10 sm:px-8 sm:pt-16">
        <Eyebrow>{eyebrow}</Eyebrow>
        <h1 className="mt-5 text-[2.75rem] font-semibold leading-none tracking-display text-balance sm:text-[4rem]">{title}</h1>
        <p className="mt-6 text-lg leading-relaxed text-muted text-pretty sm:text-xl">{lede}</p>
        <div className="mt-12 space-y-12 sm:mt-14">{children}</div>
      </main>
      <SiteFooter />
    </>
  );
}

export function ProseSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-hairline pt-8">
      <h2 className="text-[1.375rem] font-semibold tracking-heading">{title}</h2>
      <div className="mt-4 space-y-4 text-base leading-relaxed text-text-2 [&_a]:text-text [&_a]:underline [&_a]:decoration-border-strong [&_a]:underline-offset-4 [&_li]:pl-1 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5 [&_ul]:marker:text-subtle">
        {children}
      </div>
    </section>
  );
}
