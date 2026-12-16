import { notFound } from "next/navigation";
import { LogoMark, StatusDot } from "@/components/ui";
import { brand, splitTagline } from "@/lib/brand";
import { SPECIMEN } from "@/lib/check/specimen";
import { cx } from "@/lib/cx";

/**
 * DEV ONLY: the 1200x630 Open Graph / X card, rendered with the real fonts and tokens and
 * screenshotted by `node scripts/render-assets.mjs` into app/opengraph-image.png and
 * app/twitter-image.png. 404 in production.
 * The verdict card shows the /styleguide specimen (reserved .example domain: rule g).
 */
export default function OgCard() {
  if (process.env.NODE_ENV === "production") notFound();
  const { lead, accent } = splitTagline();
  const rows = SPECIMEN.evidence.filter((r) => r.status !== "unknown").slice(0, 3);

  return (
    <div id="card" className="flex h-[630px] w-[1200px] gap-14 overflow-hidden bg-bg p-[72px]">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-3.5">
          <LogoMark className="size-10" />
          <span className="text-[1.75rem] font-semibold tracking-heading">{brand.name}</span>
        </div>
        <h1 className="mt-auto text-[4.75rem] font-semibold leading-[0.98] tracking-display">
          {lead}
          <em className="font-serif font-normal tracking-serif">{accent}</em>
        </h1>
        <p className="mt-7 max-w-[32rem] text-[1.5rem] leading-snug text-muted text-balance">
          An AI agent checks a suspicious message against real sources and shows you the evidence.
        </p>
        <p className="mt-auto inline-flex items-center gap-3 font-mono text-[0.9375rem] uppercase tracking-label text-subtle">
          <span aria-hidden className="size-2 rounded-full bg-red ring-[3px] ring-red-tint" />
          Web · Telegram · free
        </p>
      </div>

      <div className="flex w-[440px] shrink-0 flex-col justify-center">
        <div className="rounded-card-lg border border-red-edge bg-red-tint p-8 shadow-hero">
          <p className="font-mono text-label uppercase text-muted">Verdict</p>
          <p className="mt-2 text-[3.25rem] font-semibold leading-none tracking-display text-red-text">Likely scam</p>
          <p className="mt-4 text-[1.1875rem] leading-snug text-text-2">Its link leads to a website that doesn&apos;t exist, and it pushes you to pay fast.</p>
          <ul className="mt-6 space-y-3 border-t border-hairline pt-6">
            {rows.map((r) => (
              <li key={r.name} className="flex items-start gap-3.5 rounded-control border border-border bg-surface px-4 py-3.5">
                <StatusDot status={r.status} className="mt-1.5" />
                <span className="min-w-0">
                  <span className={cx("block font-mono text-[0.6875rem] uppercase tracking-label", r.kind === "fact" ? "text-text-2" : "text-muted")}>
                    {r.kind === "fact" ? "Verified fact" : "Warning pattern"}
                  </span>
                  <span className="mt-1 block text-[1rem] font-medium leading-snug text-text">{r.name}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
