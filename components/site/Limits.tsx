import { Banknote, BookCheck, Clock, EyeOff, ShieldOff, Zap } from "lucide-react";
import { brand } from "@/lib/brand";
import { accent, Section, SectionHead } from "./Section";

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
    <Section id="limits" labelledBy="limits-heading">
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
    </Section>
  );
}
