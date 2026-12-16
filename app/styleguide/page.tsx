import type { Metadata } from "next";
import { ArrowRight, ImagePlus } from "lucide-react";
import type { ReactNode } from "react";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";
import {
  Button,
  Card,
  Chip,
  EvidenceRow,
  Eyebrow,
  LogoMark,
  MarkedText,
  Skeleton,
  StatusDot,
  Tag,
  VerdictBanner,
} from "@/components/ui";
import { SAMPLE_MESSAGE, SPECIMEN } from "@/lib/check/specimen";
import { colorGroups, radii } from "@/lib/design-tokens";
import type { ToolResult } from "@/lib/tools/types";

export const metadata: Metadata = { title: "Design system" };

const ev = SPECIMEN.evidence;
const marks = SPECIMEN.highlights.map((h) => ({ quote: h.quote, tone: h.status, label: h.reason }));
/** Green means one thing: the link matches the brand's official website (a different message). */
const officialMatch: ToolResult = {
  name: "Official website",
  kind: "fact",
  status: "green",
  finding: "This link goes to dhl.com, DHL's official website.",
  evidence: "dhl.com · official: dhl.com, dhl.de, dhl.co.uk, dhl.fr",
  source: "Curated list (data/official-sites.json)",
};

function Section({ id, title, note, children }: { id: string; title: string; note?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="border-t border-hairline py-12 sm:py-16">
      <div className="grid gap-8 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-12">
        <div>
          <h2 id={id} className="text-2xl font-semibold tracking-heading">
            {title}
          </h2>
          {note && <p className="mt-3 text-base text-muted">{note}</p>}
        </div>
        <div className="min-w-0">{children}</div>
      </div>
    </section>
  );
}

function Specimen({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-3 border-b border-hairline py-6 first:pt-0 last:border-b-0 sm:grid-cols-[11rem_minmax(0,1fr)] sm:items-baseline">
      <p className="font-mono text-label uppercase text-subtle">{label}</p>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export default function StyleguidePage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto w-full max-w-page px-5 pb-8 sm:px-8">
        <header className="pt-10 pb-14 sm:pt-16 sm:pb-20">
          <Eyebrow variant="pill">Design system</Eyebrow>
          <h1 className="mt-7 text-display">
            Forensic <em className="font-serif font-normal tracking-serif">night.</em>
          </h1>
          <p className="mt-6 max-w-[40rem] text-lg leading-relaxed text-muted sm:text-xl">
            Dark, restrained, high-end. Colour appears only on evidence. Every token and component used in the
            product lives on this page.
          </p>
          <p className="mt-5 max-w-[40rem] font-mono text-[0.8125rem] leading-relaxed text-subtle">
            Test data: the specimens use reserved .example domains (RFC 2606) that never resolve. Not a real check.
          </p>
        </header>

        <Section id="sg-colour" title="Colour" note="Tailwind's default palette is switched off, so only these exist.">
          <div className="space-y-10">
            {colorGroups.map((group) => (
              <div key={group.title}>
                <Eyebrow>{group.title}</Eyebrow>
                <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
                  {group.tokens.map((t) => (
                    <li key={t.name} className="rounded-card border border-hairline bg-surface p-2">
                      <div
                        className="h-20 rounded-control border border-hairline"
                        style={{ background: `var(--color-${t.name})` }}
                      />
                      <div className="px-1.5 pt-3 pb-1.5">
                        <p className="font-mono text-detail text-text">{t.name}</p>
                        <p className="font-mono text-[0.75rem] text-subtle">{t.value}</p>
                        <p className="mt-1.5 text-[0.875rem] leading-snug text-muted">{t.use}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <div>
              <Eyebrow>Tints: 12% fill, 40% edge</Eyebrow>
              <div className="mt-4 flex flex-wrap gap-3">
                <Tag tone="red">red-tint</Tag>
                <Tag tone="amber">amber-tint</Tag>
                <Tag tone="green">green-tint</Tag>
              </div>
            </div>
          </div>
        </Section>

        <Section id="sg-type" title="Type" note="Geist for UI, Instrument Serif italic for one accent phrase per heading, Geist Mono for evidence and labels.">
          <Specimen label="Display · 600 · −0.045em">
            <p className="text-[clamp(2.5rem,4.5vw,4rem)] font-semibold leading-none tracking-display">
              Take a <em className="font-serif font-normal tracking-serif">second look.</em>
            </p>
          </Specimen>
          <Specimen label="Verdict · 600">
            <p className="text-[3.25rem] font-semibold leading-none tracking-display">Likely scam</p>
          </Specimen>
          <Specimen label="Heading · 600">
            <p className="text-[1.375rem] font-semibold tracking-heading">What to do now</p>
          </Specimen>
          <Specimen label="Hero sub · 18–20px">
            <p className="text-xl leading-relaxed text-muted">An AI agent checks what it claims against real sources.</p>
          </Specimen>
          <Specimen label="Body · 16px min">
            <p className="text-base leading-relaxed text-text-2">
              Don&apos;t tap the link and don&apos;t pay anything. Check the parcel in the courier&apos;s own app.
            </p>
          </Specimen>
          <Specimen label="Mono value · 13px">
            <p className="font-mono text-detail text-text-2">parcel-redelivery-fee.example · no DNS record (NXDOMAIN)</p>
          </Specimen>
          <Specimen label="Label · 12px · 0.09em">
            <p className="font-mono text-label uppercase text-subtle">Verified fact / Google Safe Browsing</p>
          </Specimen>
        </Section>

        <Section id="sg-shape" title="Shape and depth" note="1px hairline borders. Only hero panels cast a shadow.">
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {radii.map((r) => (
              <li key={r.name} className="rounded-card border border-hairline bg-surface p-4">
                <div
                  className="h-16 border border-border-strong bg-surface-2"
                  style={{ borderRadius: r.name === "full" ? "9999px" : `var(--radius-${r.name})` }}
                />
                <p className="mt-3 font-mono text-detail text-text">{r.name}</p>
                <p className="font-mono text-[0.75rem] text-subtle">{r.value}</p>
                <p className="mt-1 text-[0.875rem] text-muted">{r.use}</p>
              </li>
            ))}
          </ul>
          <Card variant="panel" className="mt-8 p-6 sm:p-8">
            <Eyebrow>shadow-hero</Eyebrow>
            <p className="mt-2 font-mono text-detail text-text-2">0 30px 80px rgba(0,0,0,.45) on rounded-panel</p>
          </Card>
        </Section>

        <Section id="sg-motion" title="Motion" note="150–300ms, ease-out. Evidence staggers in 80ms apart. Shimmer, never spinners. All motion stops under prefers-reduced-motion.">
          <div className="grid gap-3 sm:grid-cols-3">
            {["150ms · hover, press", "300ms · rise in", "80ms · stagger step"].map((m, i) => (
              <Card key={m} className="animate-rise p-5" style={{ animationDelay: `${i * 80}ms` }}>
                <p className="font-mono text-detail text-text-2">{m}</p>
              </Card>
            ))}
          </div>
          <Card className="mt-3 p-5">
            <Eyebrow>Loading skeleton</Eyebrow>
            <Skeleton className="mt-4 h-4 w-3/4 rounded-full" />
            <Skeleton className="mt-3 h-4 w-1/2 rounded-full" />
            <Skeleton className="mt-4 h-9 w-full rounded-control" />
          </Card>
        </Section>

        <Section id="sg-actions" title="Buttons and chips" note="Primary is the light fill. Every target is at least 44px tall.">
          <div className="flex flex-wrap items-center gap-3">
            <Button size="lg">
              Check it <ArrowRight aria-hidden className="size-4.5" />
            </Button>
            <Button>Primary</Button>
            <Button variant="secondary">
              <ImagePlus aria-hidden className="size-4.5" /> Add screenshot
            </Button>
            <Button variant="secondary" size="lg">
              Secondary large
            </Button>
            <Button disabled>Disabled</Button>
          </div>
          <div className="mt-8 flex flex-wrap gap-2.5">
            <Chip>Parcel fee text</Chip>
            <Chip>Pidgin prize message</Chip>
          </div>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Tag>Beta</Tag>
            <Tag tone="red">Red flag</Tag>
            <Tag tone="outline">Unconfirmed</Tag>
            <Tag tone="amber">Amber</Tag>
            <Tag tone="green">Green</Tag>
          </div>
          <div className="mt-8 flex flex-wrap items-center gap-6">
            <Eyebrow variant="pill">AI agent · verifies, doesn&apos;t guess</Eyebrow>
            <Eyebrow>Plain eyebrow</Eyebrow>
            <span className="flex items-center gap-4">
              <StatusDot status="red" />
              <StatusDot status="amber" />
              <StatusDot status="green" />
              <StatusDot status="unknown" />
            </span>
            <span className="flex items-center gap-3">
              <LogoMark className="size-8" title="Second Look logo" />
              <LogoMark />
            </span>
          </div>
        </Section>

        <Section id="sg-cards" title="Cards">
          <div className="grid gap-3 sm:grid-cols-3">
            <Card className="p-5">
              <Eyebrow>card</Eyebrow>
              <p className="mt-2 text-base text-muted">surface, radius 20</p>
            </Card>
            <Card variant="inset" className="p-5">
              <Eyebrow>inset</Eyebrow>
              <p className="mt-2 text-base text-muted">surface-2, radius 20</p>
            </Card>
            <Card variant="panel" className="p-5">
              <Eyebrow>panel</Eyebrow>
              <p className="mt-2 text-base text-muted">radius 30, hero shadow</p>
            </Card>
          </div>
        </Section>

        <Section id="sg-evidence" title="Evidence rows" note="Every row is labelled: VERIFIED FACT (an outside source found something) or WARNING PATTERN (from the wording); a neutral row says CHECKED, or COULDN'T CHECK when the check couldn't run.">
          <ul className="space-y-3">
            {[...ev, officialMatch].map((e) => (
              <li key={e.name}>
                <EvidenceRow result={e} />
              </li>
            ))}
          </ul>
        </Section>

        <Section
          id="sg-verdict"
          title="Verdict banners"
          note="The label always comes from code. Never “safe”. Green is kept for official-site matches, so “No scam signs found” stays neutral and says it isn't a guarantee."
        >
          <div className="space-y-4">
            <VerdictBanner verdict="likely_scam" headline={SPECIMEN.headline} whatToDo={SPECIMEN.whatToDo} />
            <VerdictBanner
              verdict="suspicious"
              headline="Some things in this message don't add up. Be careful."
              whatToDo={["Call them on the number you already have for them before sending anything.", "Don't pay or send money because of this message."]}
            />
            <VerdictBanner
              verdict="cant_confirm"
              headline="A message like this can't prove that money arrived. Fake alerts look exactly like real ones."
              whatToDo={["Check your balance in your bank's app. Don't release goods or money until the money shows there."]}
            />
            <VerdictBanner
              verdict="checks_incomplete"
              headline={null}
              incomplete={["Google Safe Browsing"]}
              quick="busy"
              whatToDo={["Try again in a minute so every check can run."]}
            />
            <VerdictBanner
              verdict="no_scam_signs"
              headline="We found no scam signs in what we checked."
              whatToDo={["If anything still feels off, contact the sender using a number or website you already trust."]}
              caution="This looks like a promotion. Only use the company's official app or website, and never pay a fee to claim a prize."
            />
          </div>
        </Section>

        <Section id="sg-marked" title="Marked text" note="Exact quotes from the message, red or amber underline with a matching tint.">
          <Card className="p-5 sm:p-7">
            <MarkedText text={SAMPLE_MESSAGE} marks={marks} />
          </Card>
        </Section>
      </main>
      <SiteFooter />
    </>
  );
}
