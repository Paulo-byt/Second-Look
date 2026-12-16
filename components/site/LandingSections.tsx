import { ArrowUpRight, Banknote, BookCheck, Clock, EyeOff, Scale, ScanSearch, Send, ShieldOff, Workflow, Zap } from "lucide-react";
import type { ReactNode } from "react";
import { brand } from "@/lib/brand";
import { CHECK_TOOL_LABEL, CHECK_TOOLS } from "@/lib/check/types";
import { buttonClasses, Card, Eyebrow, StatusDot, Tag } from "@/components/ui";

/** Shared section header: eyebrow, heading (one serif accent at most), lede. */
function SectionHead({ id, eyebrow, children, lede }: { id: string; eyebrow: string; children: ReactNode; lede?: ReactNode }) {
  return (
    <div className="max-w-[44rem]">
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2 id={id} className="mt-4 text-[2.125rem] font-semibold leading-[1.05] tracking-heading text-balance sm:text-[2.75rem]">
        {children}
      </h2>
      {lede && <p className="mt-5 text-lg leading-relaxed text-muted text-pretty">{lede}</p>}
    </div>
  );
}

const accent = (s: string) => <em className="font-serif font-normal tracking-serif">{s}</em>;

const STEPS: Array<{ Icon: typeof ScanSearch; title: string; body: string; extra?: ReactNode }> = [
  {
    Icon: ScanSearch,
    title: "It reads the message",
    body: "Who it claims to be from, what it asks you to do, and every link, number and code in it. Screenshots work too. The message stays in memory and is never stored.",
  },
  {
    Icon: Workflow,
    title: "An agent picks the checks",
    body: "An AI agent decides what to verify, on top of checks that always run. Links are followed by their headers only: the suspicious page is never opened.",
    extra: (
      <ul aria-label="Checks it can run" className="mt-5 flex flex-wrap gap-2">
        {CHECK_TOOLS.filter((t) => t !== "warning_patterns").map((t) => (
          <li key={t}>
            <Tag tone="outline">{CHECK_TOOL_LABEL[t]}</Tag>
          </li>
        ))}
      </ul>
    ),
  },
  {
    Icon: Scale,
    title: "Rules decide, the AI explains",
    body: "The verdict comes from fixed rules applied to the evidence, never from the AI. The AI explains it in the message's own language, Nigerian Pidgin included.",
  },
];

export function HowItWorks() {
  return (
    <section id="how-it-works" aria-labelledby="how-heading" className="mx-auto mt-28 w-full max-w-page scroll-mt-8 px-5 sm:mt-36 sm:px-8">
      <SectionHead id="how-heading" eyebrow="How it works" lede="Every verdict comes with the evidence behind it, so you can check the checker.">
        Evidence first, then a {accent("verdict.")}
      </SectionHead>
      <ol className="mt-10 grid gap-4 md:grid-cols-3 md:gap-5">
        {STEPS.map(({ Icon, title, body, extra }, i) => (
          <li key={title}>
            <Card className="flex h-full flex-col p-6 sm:p-7">
              <div className="flex items-center justify-between">
                <span className="font-mono text-label text-subtle">{String(i + 1).padStart(2, "0")}</span>
                <Icon aria-hidden className="size-5 text-muted" strokeWidth={1.75} />
              </div>
              <h3 className="mt-8 text-[1.3125rem] font-semibold leading-snug tracking-heading">{title}</h3>
              <p className="mt-3 text-base leading-relaxed text-muted">{body}</p>
              {extra}
            </Card>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** "Also on Telegram": shown only when the bot's username is set. */
export function TelegramSection({ username }: { username: string | null }) {
  if (!username) return null;
  const link = `https://t.me/${username}`;
  return (
    <section id="telegram" aria-labelledby="telegram-heading" className="mx-auto mt-28 w-full max-w-page scroll-mt-8 px-5 sm:mt-36 sm:px-8">
      <Card variant="panel" className="grid gap-10 p-6 sm:p-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-center lg:gap-14 lg:p-14">
        <div>
          <SectionHead
            id="telegram-heading"
            eyebrow="Also on Telegram"
            lede={
              <>
                Forward any suspicious message to <span className="font-mono text-[0.95em] text-text-2">@{username}</span>, paste it, or send a
                screenshot. Same checks, same evidence, right in the chat.
              </>
            }
          >
            Check it where it {accent("arrived.")}
          </SectionHead>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <a href={link} target="_blank" rel="noopener noreferrer" className={buttonClasses("primary", "lg")}>
              <Send aria-hidden className="size-4.5" />
              Open in Telegram
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
            <p className="font-mono text-[0.8125rem] text-subtle">Private chats only · no messages stored</p>
          </div>
        </div>

        {/* What a reply looks like: plain text, no emoji, evidence labelled. */}
        <figure aria-label="Example reply from the bot" className="rounded-card-lg border border-border bg-surface-2 p-5 sm:p-6">
          <p className="font-mono text-label uppercase text-muted">Reply · example</p>
          <p className="mt-3 text-[1.0625rem] font-semibold tracking-heading text-red-text">LIKELY SCAM</p>
          <p className="mt-1.5 text-base leading-snug text-text-2">Its link leads to a website that doesn&apos;t exist, and it pushes you to pay fast.</p>
          <ul className="mt-4 space-y-2.5 border-t border-hairline pt-4">
            {[
              { status: "red" as const, label: "Verified fact", text: "The link points to a website that doesn't exist." },
              { status: "amber" as const, label: "Warning pattern", text: "It asks for a fee to release a parcel." },
            ].map((r) => (
              <li key={r.text} className="flex items-start gap-3">
                <StatusDot status={r.status} className="mt-1.5" />
                <span className="text-[0.9375rem] leading-snug text-text-2">
                  <span className="mr-1.5 font-mono text-[0.6875rem] uppercase tracking-label text-muted">{r.label}</span>
                  {r.text}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-4 flex items-center gap-2 border-t border-hairline pt-4 font-mono text-[0.75rem] text-subtle">
            <ArrowUpRight aria-hidden className="size-3.5" />
            Tap to expand: all evidence and how it was checked
          </p>
        </figure>
      </Card>
    </section>
  );
}

const LIMITS: Array<{ Icon: typeof EyeOff; title: string; body: string }> = [
  {
    Icon: EyeOff,
    title: "It never opens the page",
    body: "Links are followed through their redirects by headers only, so nothing on the page can run. That also means it can't see what the page shows you.",
  },
  {
    Icon: Clock,
    title: "New scam sites slip through",
    body: "Google's lists and domain records lag behind brand-new sites. “Not listed” is never a clean bill of health.",
  },
  {
    Icon: Banknote,
    title: "It can't confirm money arrived",
    body: "Fake credit alerts look exactly like real ones. Only your bank's app can tell you a payment landed.",
  },
  {
    Icon: BookCheck,
    title: "Official sites from trusted lists only",
    body: "Official websites come from a curated list or Wikidata, never a web search. If it can't confirm one, it says so.",
  },
  {
    Icon: Zap,
    title: "The free AI can be busy",
    body: "Then you get a quick check without it, clearly labelled: links, numbers and codes are still checked.",
  },
  {
    Icon: ShieldOff,
    title: "No checker catches every scam",
    body: `Including ${brand.name}. It never gives a message the all-clear: it shows what it found, and what it couldn't check.`,
  },
];

export function Limits() {
  return (
    <section id="limits" aria-labelledby="limits-heading" className="mx-auto mt-28 w-full max-w-page scroll-mt-8 px-5 sm:mt-36 sm:px-8">
      <SectionHead id="limits-heading" eyebrow="Honest limits" lede="Knowing where a checker stops is part of using it well.">
        What it {accent("can't")} do
      </SectionHead>
      <ul className="mt-10 grid gap-px overflow-hidden rounded-card border border-hairline bg-hairline sm:grid-cols-2 lg:grid-cols-3">
        {LIMITS.map(({ Icon, title, body }) => (
          <li key={title} className="bg-surface p-6 sm:p-7">
            <Icon aria-hidden className="size-5 text-muted" strokeWidth={1.75} />
            <h3 className="mt-5 text-[1.125rem] font-semibold leading-snug tracking-heading">{title}</h3>
            <p className="mt-2.5 text-base leading-relaxed text-muted">{body}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
