import { Checker } from "@/components/checker/Checker";
import { FactVsPattern, FaqPreview, ScamTeaser, StatsStrip, TelegramSection, TrustStrip } from "@/components/site/home/HomeSections";
import { Steps } from "@/components/site/home/Steps";
import { Limits } from "@/components/site/Limits";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";
import { brand, splitTagline } from "@/lib/brand";
import { SAMPLE_EXAMPLE_ID, storedExample, storedExampleDefanged } from "@/lib/check/example-cache";
import { botUsername } from "@/lib/site";

export default function Home() {
  const { lead, accent } = splitTagline();
  const bot = botUsername();
  // Panels show the stored result defanged; the bot preview defangs in its own formatter.
  const sample = storedExampleDefanged(SAMPLE_EXAMPLE_ID);
  const botSample = storedExample(SAMPLE_EXAMPLE_ID);

  return (
    <>
      <SiteHeader />
      <main id="main">
        <section className="mx-auto w-full max-w-hero px-5 pt-10 pb-10 text-center text-balance sm:px-8 sm:pt-16 sm:pb-12">
          <h1 className="text-display text-balance">
            {lead}
            {accent && <em className="font-serif font-normal tracking-serif">{accent}</em>}
          </h1>
          <p className="mx-auto mt-6 max-w-[44rem] text-lg leading-relaxed text-muted text-balance sm:mt-7 sm:text-xl">{brand.subhead}</p>
        </section>
        <Checker />
        <TrustStrip />
        <Steps sample={sample} />
        <FactVsPattern sample={sample} />
        <StatsStrip />
        <ScamTeaser />
        <TelegramSection username={bot} sample={botSample} />
        <FaqPreview />
        <Limits />
      </main>
      <SiteFooter />
    </>
  );
}
