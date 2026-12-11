import Link from "next/link";
import { brand } from "@/lib/brand";
import { LogoMark, Tag } from "@/components/ui";

export function SiteNav() {
  return (
    <header className="mx-auto flex h-16 w-full max-w-page items-center justify-between px-5 sm:h-20 sm:px-8">
      <Link
        href="/"
        className="-mx-2 flex min-h-11 items-center gap-2.5 rounded-control px-2"
        aria-label={`${brand.name}, home`}
      >
        <LogoMark />
        <span className="text-[1.0625rem] font-semibold tracking-heading">{brand.name}</span>
      </Link>
      <nav aria-label="Main" className="flex items-center gap-2">
        <Tag>Beta</Tag>
        <Link
          href="/styleguide"
          className="hidden min-h-11 items-center rounded-control px-3 text-[0.9375rem] text-muted transition-colors duration-150 hover:text-text sm:inline-flex"
        >
          Design system
        </Link>
      </nav>
    </header>
  );
}
