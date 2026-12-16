import type { Metadata } from "next";
import { FaqDeepLink } from "@/components/site/FaqDeepLink";
import { FaqList } from "@/components/site/FaqList";
import { accent } from "@/components/site/Section";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";
import { Eyebrow } from "@/components/ui";
import { FAQ, faqJsonLd } from "@/lib/content/faq";

const description = "Is it free, is my message stored, how does it decide, and what to do if you already clicked or paid. Plain answers.";

export const metadata: Metadata = {
  title: "FAQ",
  description,
  alternates: { canonical: "/faq" },
  openGraph: { title: "FAQ · Second Look", description, url: "/faq" },
  twitter: { title: "FAQ · Second Look", description },
};

export default function FaqPage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto w-full max-w-page px-5 pt-10 sm:px-8 sm:pt-16">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: faqJsonLd() }} />
        <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)] lg:gap-16">
          <div>
            <Eyebrow>FAQ</Eyebrow>
            <h1 className="mt-5 text-[2.75rem] font-semibold leading-none tracking-display text-balance sm:text-[4rem]">
              Plain {accent("answers.")}
            </h1>
            <p className="mt-6 max-w-[30rem] text-lg leading-relaxed text-muted text-pretty">{description}</p>
          </div>
          <FaqList items={FAQ} anchors />
        </div>
        <FaqDeepLink />
      </main>
      <SiteFooter />
    </>
  );
}
