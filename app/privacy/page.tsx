import type { Metadata } from "next";
import { ProsePage, ProseSection } from "@/components/site/ProsePage";
import { accent } from "@/components/site/Section";
import { SAFE_BROWSING_ADVISORY_URL } from "@/lib/tools/attribution";

const description = "What Second Look processes, what it never stores, and which outside services see parts of a message.";

export const metadata: Metadata = {
  title: "Privacy",
  description,
  alternates: { canonical: "/privacy" },
  openGraph: { title: "Privacy · Second Look", description, url: "/privacy" },
  twitter: { title: "Privacy · Second Look", description },
};

export default function PrivacyPage() {
  return (
    <ProsePage eyebrow="Privacy" title={<>Checked, then {accent("dropped.")}</>} lede={description}>
      <ProseSection title="What we process">
        <p>
          The message you paste or forward, and any screenshot you add, are processed in memory for the few seconds a check takes.
          Nothing about them is saved to a database or a file, written to logs, or used for analytics. There are no accounts and no
          history.
        </p>
        <p>
          To limit how many checks one person can run, we keep a short-lived counter per IP address (web) or Telegram user id. It is
          hashed, held in memory only, and forgotten within minutes. It never contains message content.
        </p>
      </ProseSection>
      <ProseSection title="Who else sees parts of a message">
        <p>A check asks outside services about what the message contains:</p>
        <ul>
          <li>
            <strong className="font-medium text-text">Google Gemini API</strong> reads the message or screenshot. We use the free tier, whose
            terms let Google use what it receives to improve its products, so don&apos;t paste passwords or full card numbers.
          </li>
          <li>
            <strong className="font-medium text-text">Google Safe Browsing</strong> is asked about the links.{" "}
            <a href={SAFE_BROWSING_ADVISORY_URL} target="_blank" rel="noopener noreferrer">
              How Safe Browsing works
            </a>
            .
          </li>
          <li>
            <strong className="font-medium text-text">Domain registries (RDAP)</strong> are asked when a link&apos;s domain was registered.
          </li>
          <li>
            <strong className="font-medium text-text">Wikidata</strong> is asked for a named brand&apos;s official website.
          </li>
          <li>
            Links are followed through their redirects by reading headers only: the page itself is never opened, so the site sees one
            request from our server, not from you.
          </li>
        </ul>
      </ProseSection>
      <ProseSection title="Telegram">
        <p>
          Messages you send the bot pass through Telegram&apos;s servers under Telegram&apos;s own terms. The bot answers in private chats
          only, stores nothing, and never logs what you send.
        </p>
      </ProseSection>
      <ProseSection title="Sharing a warning">
        <p>
          &ldquo;Warn someone&rdquo; draws its image in your browser. It contains the verdict, the scam type, the top red flag in fixed
          plain words and the link&apos;s domain, never the message text, names or numbers, and it isn&apos;t uploaded anywhere.
        </p>
      </ProseSection>
      <ProseSection title="Hosting">
        <p>The site runs on Vercel. Like any web host, it sees standard request data such as IP addresses; we don&apos;t add analytics.</p>
      </ProseSection>
    </ProsePage>
  );
}
