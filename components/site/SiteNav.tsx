"use client";

import { ArrowRight, Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { brand } from "@/lib/brand";
import { cx } from "@/lib/cx";
import { FOCUS_CHECKER_EVENT } from "@/lib/site";
import { LogoMark } from "@/components/ui";
import { NAV_LINKS } from "./links";

const quietLink =
  "inline-flex min-h-11 items-center rounded-control px-3 text-[0.9375rem] text-muted transition-colors duration-150 hover:text-text";

/**
 * Minimal nav: four quiet text links and one solid light pill. Transparent at the top of the
 * page; once you scroll, a blurred surface with a hairline border. Its height never changes, so
 * nothing below it moves while you scroll. On small screens the
 * links move into a sheet (a modal <dialog>: focus stays inside, Esc closes it).
 */
export function SiteNav({ telegram = false }: { telegram?: boolean }) {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const sheetRef = useRef<HTMLDialogElement>(null);
  const links = NAV_LINKS.filter((l) => telegram || l.label !== "Telegram");

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // "Check a message": on the home page, scroll to the checker and focus it; elsewhere, go there.
  function checkMessage(e: MouseEvent<HTMLAnchorElement>) {
    sheetRef.current?.close();
    if (pathname !== "/") return;
    e.preventDefault();
    window.history.replaceState(null, "", "/#check");
    window.dispatchEvent(new Event(FOCUS_CHECKER_EVENT));
  }

  // Keep Tab inside the open sheet (wrap from last to first and back); Esc closes it natively.
  function trapFocus(e: KeyboardEvent<HTMLDialogElement>) {
    if (e.key !== "Tab") return;
    const items = [...e.currentTarget.querySelectorAll<HTMLElement>("a[href], button")];
    const first = items[0];
    const last = items.at(-1);
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last?.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first?.focus();
    }
  }

  const cta = (className?: string) => (
    <Link
      href="/#check"
      onClick={checkMessage}
      className={cx(
        "min-h-11 items-center gap-1.5 rounded-full bg-text px-4 text-[0.9375rem] font-medium whitespace-nowrap text-bg transition-colors duration-150 hover:bg-text-2",
        className ?? "inline-flex",
      )}
    >
      Check a message
    </Link>
  );

  return (
    <header
      data-site-nav
      data-scrolled={scrolled || undefined}
      className={cx(
        "sticky top-0 z-40 border-b transition-[background-color,border-color] duration-200 ease-out-soft",
        scrolled ? "border-hairline bg-bg/80 backdrop-blur-md" : "border-transparent bg-transparent",
      )}
    >
      <div
        className={cx(
          // One fixed height: a nav that shrinks on scroll shifts the whole page under it.
          "mx-auto flex h-16 w-full max-w-page items-center justify-between gap-4 px-5 sm:px-8",
        )}
      >
        <Link href="/" data-home-link className="-mx-2 flex min-h-11 items-center gap-2.5 rounded-control px-2" aria-label={`${brand.name}, home`}>
          <LogoMark />
          <span className="text-[1.0625rem] font-semibold whitespace-nowrap tracking-heading">{brand.name}</span>
        </Link>

        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className={quietLink} aria-current={pathname === l.href ? "page" : undefined}>
              {l.label}
            </Link>
          ))}
          {cta("ml-3 inline-flex")}
        </nav>

        <div className="flex items-center gap-1.5 md:hidden">
          {cta("hidden px-3.5 text-[0.875rem] sm:inline-flex")}
          <button
            type="button"
            onClick={() => sheetRef.current?.showModal()}
            aria-label="Open menu"
            aria-haspopup="dialog"
            className="inline-flex size-11 items-center justify-center rounded-control text-text-2 transition-colors duration-150 hover:text-text"
          >
            <Menu aria-hidden className="size-5" />
          </button>
        </div>
      </div>

      {/* Mobile menu sheet. A modal dialog keeps focus inside it and closes on Esc. */}
      <dialog
        ref={sheetRef}
        aria-label="Menu"
        onClick={(e) => e.target === e.currentTarget && sheetRef.current?.close()}
        onKeyDown={trapFocus}
        className="m-0 mt-0 w-full max-w-none rounded-b-panel border-b border-hairline bg-surface p-0 text-text shadow-hero backdrop:bg-bg/70 backdrop:backdrop-blur-sm open:animate-fade md:hidden"
      >
        <div className="px-5 pt-3 pb-6">
          <div className="flex h-14 items-center justify-between">
            <span className="flex items-center gap-2.5">
              <LogoMark />
              <span className="text-[1.0625rem] font-semibold tracking-heading">{brand.name}</span>
            </span>
            <button
              type="button"
              onClick={() => sheetRef.current?.close()}
              aria-label="Close menu"
              className="-mr-2 inline-flex size-11 items-center justify-center rounded-control text-text-2 hover:text-text"
            >
              <X aria-hidden className="size-5" />
            </button>
          </div>
          <nav aria-label="Menu" className="mt-3">
            <ul className="divide-y divide-hairline border-y border-hairline">
              {links.map((l) => (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    onClick={() => sheetRef.current?.close()}
                    className="flex min-h-14 items-center justify-between text-lg text-text-2 hover:text-text"
                  >
                    {l.label}
                    <ArrowRight aria-hidden className="size-4.5 text-subtle" />
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          {cta("mt-6 flex w-full justify-center min-h-13 text-base")}
        </div>
      </dialog>
    </header>
  );
}
