import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";
import { buttonClasses, Eyebrow } from "@/components/ui";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto w-full max-w-hero px-5 pt-16 pb-8 text-center text-balance sm:px-8 sm:pt-24">
        <Eyebrow variant="pill">404 · not found</Eyebrow>
        <h1 className="mt-7 text-display text-balance sm:mt-9">
          Nothing to check <em className="font-serif font-normal tracking-serif">here.</em>
        </h1>
        <p className="mx-auto mt-6 max-w-[34rem] text-lg leading-relaxed text-muted text-pretty sm:text-xl">
          This page doesn&apos;t exist. If the link came in a message you weren&apos;t expecting, that message is worth a second look too.
        </p>
        <Link href="/" className={buttonClasses("primary", "lg", "mt-10")}>
          Check a message
          <ArrowRight aria-hidden className="size-4.5" />
        </Link>
      </main>
      <SiteFooter />
    </>
  );
}
