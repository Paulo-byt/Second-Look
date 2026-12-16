"use client";

import "./globals.css";

/**
 * Last resort when the root layout itself fails: replaces it, so it brings its own html/body and
 * styles. System fonts here (the layout's font setup may be what failed). No error details shown.
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body className="min-h-dvh">
        <main className="mx-auto w-full max-w-hero px-5 pt-24 pb-16 text-center text-balance sm:px-8 sm:pt-32">
          <h1 className="text-display text-balance">Something went wrong.</h1>
          <p className="mx-auto mt-6 max-w-[34rem] text-lg leading-relaxed text-muted text-pretty">
            Nothing you pasted was stored. Try again in a moment.
          </p>
          <button
            type="button"
            onClick={() => retry()}
            className="mt-10 inline-flex min-h-13 items-center justify-center rounded-button-lg bg-text px-6 text-base font-medium text-bg"
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
