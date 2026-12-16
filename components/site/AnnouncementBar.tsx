"use client";

import { ArrowRight, X } from "lucide-react";
import Link from "next/link";

/** localStorage key; read before first paint by the script in app/layout.tsx (no layout shift). */
export const ANNOUNCE_KEY = "sl-announce-dismissed";

/**
 * One slim line above the nav. Dismissing it hides it on this device; the inline script in the
 * root layout sets html[data-announce="off"] before paint, so it never flashes back.
 */
export function AnnouncementBar({ href }: { href: string }) {
  function dismiss() {
    document.documentElement.dataset.announce = "off";
    // The button is gone now: hand focus to the home link rather than losing it.
    document.querySelector<HTMLElement>("[data-home-link]")?.focus();
    try {
      localStorage.setItem(ANNOUNCE_KEY, "1");
    } catch {
      /* private mode: hidden for this page view only */
    }
  }

  return (
    <div className="announce-bar border-b border-hairline bg-surface">
      <div className="relative mx-auto flex w-full max-w-page items-center justify-center pr-12 pl-3 sm:px-14">
        <Link
          href={href}
          className="group inline-flex min-h-11 min-w-0 items-center gap-2 rounded-control px-2 text-[0.875rem] text-muted transition-colors duration-150 hover:text-text"
        >
          <span className="font-mono text-[0.6875rem] uppercase tracking-label text-text-2">New</span>
          <span className="truncate">
            <span className="sm:hidden">Forward scams to our Telegram bot</span>
            <span className="hidden sm:inline">Forward any suspicious message to our Telegram bot</span>
          </span>
          <ArrowRight aria-hidden className="size-3.5 shrink-0 transition-transform duration-150 ease-out-soft group-hover:translate-x-0.5" />
        </Link>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss announcement"
          className="absolute top-0 right-1 inline-flex size-11 items-center justify-center rounded-control text-subtle transition-colors duration-150 hover:text-text sm:right-4"
        >
          <X aria-hidden className="size-4" />
        </button>
      </div>
    </div>
  );
}
