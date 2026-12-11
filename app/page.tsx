import { Checker } from "@/components/checker/Checker";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteNav } from "@/components/site/SiteNav";
import { Eyebrow } from "@/components/ui";
import { brand, splitTagline } from "@/lib/brand";

export default function Home() {
  const { lead, accent } = splitTagline();

  return (
    <>
      <SiteNav />
      <main id="main">
        <section className="mx-auto w-full max-w-hero px-5 pt-12 pb-10 text-center sm:px-8 sm:pt-16 sm:pb-12">
          <Eyebrow variant="pill">AI agent · verifies, doesn&apos;t guess</Eyebrow>
          <h1 className="mt-7 text-display text-balance sm:mt-9">
            {lead}
            {accent && <em className="font-serif font-normal tracking-serif">{accent}</em>}
          </h1>
          <p className="mx-auto mt-6 max-w-[40rem] text-lg leading-relaxed text-muted text-pretty sm:mt-7 sm:text-xl">
            {brand.description}
          </p>
        </section>
        <Checker />
      </main>
      <SiteFooter />
    </>
  );
}
