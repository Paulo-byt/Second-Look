import Link from "next/link";
import { brand } from "@/lib/brand";
import { LogoMark } from "@/components/ui";

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-hairline sm:mt-32">
      <div className="mx-auto flex w-full max-w-page flex-col gap-6 px-5 py-10 sm:flex-row sm:items-start sm:justify-between sm:px-8">
        <div className="flex items-center gap-2.5">
          <LogoMark className="size-5" />
          <span className="font-medium">{brand.name}</span>
        </div>
        <p className="max-w-[34rem] text-base text-muted">
          No checker catches every scam, including this one. We show our evidence so you can verify it, and we
          never store your messages.
        </p>
        <Link
          href="/styleguide"
          className="-mx-2 inline-flex min-h-11 items-center self-start rounded-control px-2 font-mono text-label uppercase text-subtle hover:text-text"
        >
          Design system
        </Link>
      </div>
    </footer>
  );
}
