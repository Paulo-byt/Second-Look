"use client";

import Link from "next/link";
import { RotateCcw } from "lucide-react";
import { Button, buttonClasses, Eyebrow } from "@/components/ui";

/**
 * The page itself failed to render (checks never land here: they degrade on their own).
 * No error details are shown or logged: they could contain a message (rule d).
 */
export default function Error({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main id="main" className="mx-auto w-full max-w-hero px-5 pt-24 pb-16 text-center text-balance sm:px-8 sm:pt-32">
      <Eyebrow variant="pill">Something broke</Eyebrow>
      <h1 className="mt-7 text-display text-balance sm:mt-9">
        This page didn&apos;t <em className="font-serif font-normal tracking-serif">load.</em>
      </h1>
      <p className="mx-auto mt-6 max-w-[34rem] text-lg leading-relaxed text-muted text-pretty sm:text-xl">
        That&apos;s on us, not you. Nothing you pasted was stored. Try again, or start over from the home page.
      </p>
      <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
        <Button size="lg" onClick={() => retry()}>
          <RotateCcw aria-hidden className="size-4.5" />
          Try again
        </Button>
        <Link href="/" className={buttonClasses("secondary", "lg")}>
          Home
        </Link>
      </div>
    </main>
  );
}
