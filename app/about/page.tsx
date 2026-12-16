import type { Metadata } from "next";
import { ProsePage, ProseSection } from "@/components/site/ProsePage";
import { accent } from "@/components/site/Section";
import { REPO_URL } from "@/lib/site";

const description = "Second Look was built by Paul Adesola during Zura Hack: Beta Edition, on free tiers, as an AI agent that verifies before it judges.";

export const metadata: Metadata = {
  title: "About",
  description,
  alternates: { canonical: "/about" },
  openGraph: { title: "About · Second Look", description, url: "/about" },
  twitter: { title: "About · Second Look", description },
};

const CREDITS: Array<{ name: string; what: string }> = [
  { name: "Google Gemini", what: "reads messages and screenshots, plans the checks, explains the verdict" },
  { name: "Google Safe Browsing", what: "known dangerous links" },
  { name: "RDAP", what: "when a domain was registered, from the public registries" },
  { name: "Wikidata", what: "brands' official websites (P856)" },
  { name: "OpenPhish and phishunt.io", what: "the real reported phishing links in our tests" },
  { name: "Claude Code", what: "pair-programmed the build" },
];

export default function AboutPage() {
  return (
    <ProsePage eyebrow="About" title={<>Built to {accent("verify.")}</>} lede={description}>
      <ProseSection title="Why">
        <p>
          Scam messages work because they look real and arrive when you&apos;re busy. Most checkers either guess or tell you to &ldquo;be
          careful&rdquo;. Second Look checks what a message claims against real sources, shows you the evidence, and is honest about what it
          couldn&apos;t check. It never calls a message safe.
        </p>
      </ProseSection>
      <ProseSection title="Who">
        <p>
          Paul Adesola, as a solo entry to Zura Hack: Beta Edition (AI and agents track), December 2026. All the code was written during
          the hackathon, on a $0 budget.
        </p>
      </ProseSection>
      <ProseSection title="Credits">
        <ul>
          {CREDITS.map((c) => (
            <li key={c.name}>
              <strong className="font-medium text-text">{c.name}</strong>: {c.what}
            </li>
          ))}
        </ul>
      </ProseSection>
      <ProseSection title="Open source">
        <p>
          The code is on{" "}
          <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
            GitHub
          </a>{" "}
          under the MIT licence.
        </p>
      </ProseSection>
    </ProsePage>
  );
}
