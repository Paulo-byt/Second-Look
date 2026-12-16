import { ArrowRight, ArrowUpRight, Send } from "lucide-react";
import Link from "next/link";
import { encode } from "uqr";
import { FaqList } from "@/components/site/FaqList";
import { buttonClasses, Card, EvidenceRow } from "@/components/ui";
import { FAQ, FAQ_PREVIEW_IDS } from "@/lib/content/faq";
import { SCAMS } from "@/lib/content/scams";
import type { CachedResult } from "@/lib/check/example-cache";
import { snapshotStats } from "@/lib/demo/stats";
import { formatResult } from "@/lib/telegram/format";
import { REPO_URL } from "@/lib/site";
import { accent, Section, SectionHead } from "../Section";

const TRUST_SOURCES = ["Google Safe Browsing", "domain registries (RDAP)", "Wikidata official sites", "phone-number data", "GSM codes"];

/**
 * Honest trust strip: what it actually checks with. Text only, no logos. Each source stays whole
 * on its line (no "(RDAP)" starting a line); the separators sit with the item before them.
 */
export function TrustStrip() {
  return (
    <section aria-label="What it checks with" className="mx-auto mt-14 w-full max-w-page px-5 sm:mt-16 sm:px-8">
      <p className="mx-auto max-w-[56rem] text-center font-mono text-[0.75rem] leading-relaxed tracking-[0.02em] text-subtle text-balance sm:text-[0.8125rem]">
        <span className="whitespace-nowrap">
          <span className="uppercase tracking-label text-muted">Verifies with</span>
          <span aria-hidden className="mx-2 text-subtle">
            /
          </span>
        </span>{" "}
        {TRUST_SOURCES.map((item, i) => (
          <span key={item}>
            <span className="whitespace-nowrap">
              {item}
              {i < TRUST_SOURCES.length - 1 && <span aria-hidden>{" ·"}</span>}
            </span>
            {i < TRUST_SOURCES.length - 1 && " "}
          </span>
        ))}
      </p>
    </section>
  );
}

/** "Fact vs pattern": the two labels, shown with two real evidence rows from the sample. */
export function FactVsPattern({ sample }: { sample: CachedResult | null }) {
  const fact = sample?.evidence.find((e) => e.kind === "fact" && e.status === "red");
  const pattern = sample?.evidence.find((e) => e.kind === "pattern" && e.status !== "unknown");
  if (!fact || !pattern) return null;
  const cols = [
    { row: fact, title: "Verified fact", body: "Checked against an outside source: a domain registry, Google's list, the brand's official website." },
    { row: pattern, title: "Warning pattern", body: "Read from the wording: a deadline, a threat, a fee. A pattern alone can make a message Suspicious, never Likely scam." },
  ];
  return (
    <Section id="fact-vs-pattern" labelledBy="fvp-heading">
      <SectionHead id="fvp-heading" eyebrow="Fact vs pattern" dim="Every line says which one it is.">
        Some evidence is checked. Some is read.
      </SectionHead>
      <div className="mt-12 grid gap-5 lg:grid-cols-2">
        {cols.map(({ row, title, body }) => (
          <div key={title}>
            <h3 className="font-mono text-label uppercase text-text-2">{title}</h3>
            <p className="mt-2 max-w-[34rem] text-base text-muted">{body}</p>
            <EvidenceRow result={row} className="mt-5" />
          </div>
        ))}
      </div>
    </Section>
  );
}

const FEED_NAME: Record<string, string> = { openphish: "OpenPhish", phishunt: "phishunt.io", urlhaus: "URLhaus" };

const dayFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Stats built only from the dated demo snapshot (lib/demo/stats.ts). */
export function StatsStrip() {
  const s = snapshotStats();
  if (!s || !s.phishing) return null;
  const date = dayFormat.format(new Date(s.takenAt));
  const figures = [
    { value: `${s.flagged}/${s.phishing}`, label: "real reported phishing links flagged with a red verified fact" },
    { value: `${s.onGoogleList}/${s.phishing}`, label: "of them were on Google's Safe Browsing list that day" },
    { value: `${s.officialMatched}/${s.official}`, label: "official sites matched as controls" },
  ];
  return (
    <Section id="tested" labelledBy="tested-heading">
      <div className="rounded-panel border border-hairline bg-surface p-6 sm:p-10">
        <h2 id="tested-heading" className="font-mono text-label uppercase text-subtle">
          In our test on {date}
        </h2>
        <dl className="mt-8 grid gap-8 sm:grid-cols-3 sm:gap-6">
          {figures.map((f) => (
            <div key={f.label} className="border-t border-hairline pt-5">
              <dt className="sr-only">{f.label}</dt>
              <dd className="text-[2.75rem] font-semibold leading-none tracking-display tabular-nums sm:text-[3.5rem]">{f.value}</dd>
              <dd className="mt-3 max-w-[18rem] text-base text-muted">{f.label}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-8 max-w-[60rem] text-[0.9375rem] text-muted text-pretty">
          Links from public feeds ({s.feeds.map((f) => FEED_NAME[f] ?? f).join(", ")}), checked by headers only, stored with the date.{" "}
          <a
            href={`${REPO_URL}/tree/main/data/demo`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-text-2 underline decoration-border-strong underline-offset-4 hover:text-text"
          >
            See the data
            <ArrowUpRight aria-hidden className="size-3.5" />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </p>
      </div>
    </Section>
  );
}

/** Four scams from the guide, each a short title and one sentence. */
export function ScamTeaser() {
  const picks = ["parcel-fee", "account-suspension", "new-number", "fake-investment"].map((id) => SCAMS.find((s) => s.id === id)!);
  return (
    <Section id="scam-guide" labelledBy="scams-heading">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <SectionHead id="scams-heading" eyebrow="Scam guide" lede="How each one works, its red flags, and a real example to run through the checker.">
          Know the {accent("script.")}
        </SectionHead>
        <Link href="/scams" className={buttonClasses("secondary", "md")}>
          All eight scams
          <ArrowRight aria-hidden className="size-4" />
        </Link>
      </div>
      <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {picks.map((s, i) => (
          <li key={s.id}>
            <Link
              href={`/scams#${s.id}`}
              className="group flex h-full flex-col rounded-card border border-hairline bg-surface p-6 transition-[border-color,background-color] duration-200 ease-out-soft hover:border-border-strong hover:bg-raised"
            >
              <span className="font-mono text-label text-subtle">{String(i + 1).padStart(2, "0")}</span>
              <span className="mt-8 text-[1.1875rem] font-semibold leading-snug tracking-heading text-balance">{s.title}</span>
              <span className="mt-2.5 text-base leading-relaxed text-muted">{s.summary}</span>
              <span className="mt-auto inline-flex items-center gap-1.5 pt-6 font-mono text-[0.75rem] uppercase tracking-label text-subtle group-hover:text-text">
                Read more
                <ArrowRight aria-hidden className="size-3.5" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** A QR code as one SVG path (light tile, dark modules: every phone camera reads it). */
function QrCode({ value, label }: { value: string; label: string }) {
  const { data, size } = encode(value, { ecc: "M", border: 2 });
  let d = "";
  data.forEach((row, y) => row.forEach((on, x) => on && (d += `M${x} ${y}h1v1h-1z`)));
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} className="size-36 rounded-control bg-text" shapeRendering="crispEdges">
      <path d={d} fill="var(--color-bg)" />
    </svg>
  );
}

/** Telegram's reply HTML (our own escaped output) with only its formatting tags kept. */
function telegramHtml(html: string): string {
  return html.replace(/<[^>]*>/g, (tag) => {
    const m = /^<(\/?)(b|i|code|blockquote)(?: expandable)?>$/.exec(tag);
    return m ? `<${m[1]}${m[2]}>` : tag.replace(/</g, "&lt;").replace(/>/g, "&gt;");
  });
}

/** "Also on Telegram": QR on desktop, a button on mobile, and a real reply from the bot's formatter. */
export function TelegramSection({ username, sample }: { username: string | null; sample: CachedResult | null }) {
  if (!username) return null;
  const link = `https://t.me/${username}`;
  return (
    <Section id="telegram" labelledBy="telegram-heading">
      <Card variant="panel" className="grid gap-10 p-6 sm:p-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)] lg:gap-14 lg:p-14">
        <div className="flex flex-col lg:self-center">
          <SectionHead
            id="telegram-heading"
            eyebrow="Also on Telegram"
            lede={
              <>
                Forward a suspicious message to <span className="font-mono text-[0.95em] text-text-2">@{username}</span>, paste it, or send a screenshot.
                Same checks, same evidence, right in the chat.
              </>
            }
          >
            Check it where it {accent("arrived.")}
          </SectionHead>
          <div className="mt-8 flex flex-wrap items-center gap-3 lg:hidden">
            <a href={link} target="_blank" rel="noopener noreferrer" className={buttonClasses("primary", "lg")}>
              <Send aria-hidden className="size-4.5" />
              Open in Telegram
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </div>
          <div className="mt-10 hidden items-center gap-6 lg:flex">
            <QrCode value={link} label={`QR code: opens @${username} in Telegram`} />
            <div>
              <p className="font-mono text-label uppercase text-subtle">Scan with your phone</p>
              <p className="mt-2 text-base text-muted">
                Or open{" "}
                <a href={link} target="_blank" rel="noopener noreferrer" className="text-text-2 underline decoration-border-strong underline-offset-4 hover:text-text">
                  t.me/{username}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </p>
              <p className="mt-4 font-mono text-[0.75rem] text-subtle">Private chats only · no messages stored</p>
            </div>
          </div>
        </div>

        {sample && (
          <figure className="min-w-0">
            <div className="rounded-card-lg border border-border bg-surface-2 p-4 sm:p-5">
              <p className="flex items-center justify-between font-mono text-label uppercase text-subtle">
                <span>@{username}</span>
                <span>bot</span>
              </p>
              {/* Capped with a soft fade at the bottom (a mask, not a colour): the full reply is long. */}
              <div
                className="tg-reply mt-3 max-h-[24.5rem] overflow-hidden text-[0.9375rem] leading-relaxed whitespace-pre-wrap text-text-2 wrap-break-word [mask-image:linear-gradient(to_bottom,#000_72%,transparent)]"
                dangerouslySetInnerHTML={{ __html: telegramHtml(formatResult(sample)) }}
              />
            </div>
            <figcaption className="mt-3 px-1 font-mono text-[0.75rem] text-subtle">
              <span className="text-muted">Full reply in Telegram.</span> The bot&apos;s real reply to a stored example, from the same formatter.
            </figcaption>
          </figure>
        )}
      </Card>
    </Section>
  );
}

/** Four questions from the FAQ. */
export function FaqPreview() {
  const items = FAQ_PREVIEW_IDS.map((id) => FAQ.find((q) => q.id === id)!);
  return (
    <Section id="faq" labelledBy="faq-heading">
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:gap-16">
        <div>
          <SectionHead id="faq-heading" eyebrow="Questions" dim="Asked plainly, answered plainly.">
            Before you trust a checker.
          </SectionHead>
          <Link href="/faq" className={buttonClasses("secondary", "md", "mt-8")}>
            All questions
            <ArrowRight aria-hidden className="size-4" />
          </Link>
        </div>
        <FaqList items={items} linkTo="/faq" />
      </div>
    </Section>
  );
}
