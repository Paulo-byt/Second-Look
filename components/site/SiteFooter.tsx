import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { brand } from "@/lib/brand";
import { botUsername } from "@/lib/site";
import { LogoMark } from "@/components/ui";
import { footerColumns } from "./links";

const CREDITS = ["Gemini", "Google Safe Browsing", "RDAP", "Wikidata", "OpenPhish", "phishunt.io", "Claude Code"];

export function SiteFooter() {
  const columns = footerColumns(botUsername());
  return (
    <footer className="mt-24 overflow-hidden border-t border-hairline sm:mt-36">
      <div className="mx-auto w-full max-w-page px-5 pt-14 sm:px-8 sm:pt-20">
        <div className="grid gap-12 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,2fr)] lg:gap-16">
          <div className="max-w-[24rem]">
            <div className="flex items-center gap-2.5">
              <LogoMark className="size-5" />
              <span className="font-medium">{brand.name}</span>
            </div>
            <p className="mt-5 text-base text-muted text-pretty">
              No checker catches every scam, including this one. We show our evidence so you can verify it, and we never store your
              messages.
            </p>
            <p className="mt-5 font-mono text-label uppercase text-subtle">Built for Zura Hack: Beta Edition</p>
          </div>

          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3">
            {columns.map((col) => (
              <div key={col.title}>
                <h2 className="font-mono text-label uppercase text-subtle">{col.title}</h2>
                <ul className="mt-3">
                  {col.links.map((l) => (
                    <li key={l.label}>
                      {l.external ? (
                        <a
                          href={l.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="-mx-1 inline-flex min-h-11 items-center gap-1 rounded-control px-1 text-[0.9375rem] text-muted transition-colors duration-150 hover:text-text"
                        >
                          {l.label}
                          <ArrowUpRight aria-hidden className="size-3.5 text-subtle" />
                          <span className="sr-only"> (opens in a new tab)</span>
                        </a>
                      ) : (
                        <Link
                          href={l.href}
                          className="-mx-1 inline-flex min-h-11 items-center rounded-control px-1 text-[0.9375rem] text-muted transition-colors duration-150 hover:text-text"
                        >
                          {l.label}
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>

        <div className="mt-14 flex flex-col gap-3 border-t border-hairline py-6 font-mono text-[0.75rem] text-subtle sm:flex-row sm:items-center sm:justify-between">
          <p>
            <span className="uppercase tracking-label">Credits</span>
            <span aria-hidden> · </span>
            <span className="sr-only">: </span>
            {CREDITS.map((c, i) => (
              <span key={c}>
                <span className="whitespace-nowrap">
                  {c}
                  {i < CREDITS.length - 1 && <span aria-hidden>{" ·"}</span>}
                </span>
                {i < CREDITS.length - 1 && " "}
              </span>
            ))}
          </p>
          <p>MIT licence · 2026</p>
        </div>
      </div>

      {/* A large, dim wordmark: decoration only, drawn by CSS so it isn't read or checked as text. */}
      <div
        aria-hidden
        data-wordmark={brand.name}
        className="pointer-events-none mx-auto -mb-[0.2em] w-full max-w-page select-none overflow-hidden px-5 text-center text-[clamp(3rem,14.5vw,12rem)] font-semibold leading-none tracking-display whitespace-nowrap text-hairline before:content-[attr(data-wordmark)] sm:px-8"
      />
    </footer>
  );
}
