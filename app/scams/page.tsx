import type { Metadata } from "next";
import testMessages from "@/data/test-messages.json";
import { ScamGuide, type GuideExample } from "@/components/site/ScamGuide";
import { accent } from "@/components/site/Section";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";
import { Eyebrow } from "@/components/ui";
import { storedExample } from "@/lib/check/example-cache";
import { VERDICT_LABEL } from "@/lib/check/types";
import { SCAMS } from "@/lib/content/scams";
import { fillDemoLinksDefanged } from "@/lib/demo/links";

const description = "Eight common scams: how each works, its red flags, what to do, and a real example you can run through the checker.";

export const metadata: Metadata = {
  title: "Scam guide",
  description,
  alternates: { canonical: "/scams" },
  openGraph: { title: "Scam guide · Second Look", description, url: "/scams" },
  twitter: { title: "Scam guide · Second Look", description },
};

/** Example texts with links DEFANGED for display; the stored verdict for each. */
function guideExamples(): Record<string, GuideExample> {
  const out: Record<string, GuideExample> = {};
  for (const s of SCAMS) {
    const m = testMessages.messages.find((x) => x.id === s.exampleId);
    if (!m) continue;
    const stored = storedExample(s.exampleId);
    const v = stored?.verdict;
    out[s.exampleId] = {
      text: fillDemoLinksDefanged(m.text),
      verdict: v ? VERDICT_LABEL[v] : null,
      tone: v === "likely_scam" ? "red" : v === "suspicious" || v === "cant_confirm" ? "amber" : "unknown",
    };
  }
  return out;
}

export default function ScamsPage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto w-full max-w-page px-5 pt-10 sm:px-8 sm:pt-16">
        <Eyebrow>Scam guide</Eyebrow>
        <h1 className="mt-5 max-w-[52rem] text-[2.75rem] font-semibold leading-none tracking-display text-balance sm:text-[4rem]">
          Eight scams, and how to {accent("spot them.")}
        </h1>
        <p className="mt-6 max-w-[42rem] text-lg leading-relaxed text-muted text-pretty sm:text-xl">{description}</p>
        <ScamGuide examples={guideExamples()} />
      </main>
      <SiteFooter />
    </>
  );
}
