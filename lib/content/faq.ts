import { brand } from "@/lib/brand";
import { CHECK_LIMIT } from "@/lib/rate-limit";
import { REPO_URL } from "@/lib/site";

/**
 * FAQ (/faq, and four of them on the home page). Answers are plain-text paragraphs so the same
 * words feed the FAQPage structured data. Every answer must match what the app actually does.
 * "I already clicked or paid" gives generic steps only: no phone numbers.
 */
export interface FaqItem {
  /** Anchor id: /faq#<id>. */
  id: string;
  question: string;
  answer: string[];
  link?: { href: string; label: string };
}

const perWindow = `${CHECK_LIMIT.limit} checks every ${CHECK_LIMIT.windowMs / 60_000} minutes`;

export const FAQ: readonly FaqItem[] = [
  {
    id: "free",
    question: "Is it free?",
    answer: [
      `Yes. ${brand.name} runs on free tiers only, with no ads and no sign-up.`,
      `To share the free AI allowance fairly, each person can run ${perWindow}. If the day's AI allowance runs out, you still get a quick check of links, numbers and codes without the AI, clearly labelled. The built-in examples never count.`,
    ],
  },
  {
    id: "storage",
    question: "Do you store my message?",
    answer: [
      "No. Your message is processed in memory to run the check and then dropped. It isn't saved, logged or used for analytics, and nothing about it is kept to build a history.",
      "To check it, parts of it are sent to outside services: the text (or screenshot) to Google's Gemini API to be read, links to Google Safe Browsing, domain names to public domain registries (RDAP), and a brand name to Wikidata. We use Gemini's free tier, whose terms let Google use what it receives to improve its products, so don't paste passwords or full card numbers.",
    ],
    link: { href: "/privacy", label: "Privacy in full" },
  },
  {
    id: "how-it-decides",
    question: "How does it decide?",
    answer: [
      "An AI agent reads the message and picks which checks to run, on top of checks that always run. Fixed rules then decide the verdict from the evidence; the AI only explains it.",
      "Likely scam needs at least one verified fact against an outside source, such as a link that doesn't go to the brand's official website or one on Google's list. Warning patterns in the wording alone make a message Suspicious at most.",
    ],
    link: { href: "/how-it-works", label: "How it works, in full" },
  },
  {
    id: "wrong",
    question: "Can it be wrong?",
    answer: [
      "Yes, both ways. New scam sites often aren't on any list yet, and a real message can trip a warning pattern. That's why every verdict comes with the evidence behind it, so you can check the checker.",
      `${brand.name} never gives a message the all-clear. The best it says is “No scam signs found”, which isn't a guarantee.`,
    ],
  },
  {
    id: "real-message-flagged",
    question: "A real message got flagged. Why?",
    answer: [
      "Real messages sometimes use the same tricks as scams: a deadline, a threat to close an account, or a link to a domain the brand doesn't list as its official website. Any of those can make a message Suspicious.",
      "Open the evidence to see exactly which check fired. If in doubt, contact the organisation through its own app, or a number or website you already trust, never through the message.",
    ],
  },
  {
    id: "already-acted",
    question: "I already clicked or paid. What now?",
    answer: [
      "Act quickly, and stay calm. Contact your bank through its app or the number on the back of your card, tell them what happened, and ask them to block the card or reverse the payment if they can.",
      "Change the password of any account you entered on the page, and of any other account using the same password, then turn on two-step verification. If you dialled a code that starts with **, dial ##002# to cancel call forwarding.",
      "Never pay anyone who offers to “recover” your money for a fee: recovery services that contact you are a second scam. Report the message to your bank and your country's fraud or cybercrime agency.",
    ],
  },
  {
    id: "languages",
    question: "Which languages does it understand?",
    answer: [
      "It reads messages in any language the AI understands, and the summary and what-to-do steps reply in the message's own language and tone, including Nigerian Pidgin. Evidence lines stay in plain English so they can be compared and checked.",
    ],
  },
  {
    id: "whatsapp",
    question: "Does it work with WhatsApp messages?",
    answer: [
      "Yes. Copy the text and paste it here, or take a screenshot and add it. It works the same for SMS, email, Instagram or any other DM.",
      "On Telegram, you can forward a message straight to our bot.",
    ],
  },
  {
    id: "why-telegram",
    question: "Why a Telegram bot?",
    answer: [
      "Suspicious messages arrive on your phone, so checking one should be a forward away. Telegram's Bot API is free and lets you forward a message, paste it or send a screenshot right in the chat. WhatsApp's business platform charges businesses for messages, and this project runs on free tiers only.",
      "The bot only answers in private chats and stores nothing: the full evidence travels inside its reply.",
    ],
  },
  {
    id: "screenshots",
    question: "What happens to my screenshot?",
    answer: [
      "Large screenshots are shrunk in your browser before they're sent (longest side 2000 pixels). It's read by Google's Gemini API to pull out the text, checked in memory, and never stored or logged.",
      "Crop out anything you don't need checked, like your account balance or contacts' names.",
    ],
  },
  {
    id: "who-built-this",
    question: "Who built this?",
    answer: [
      `Paul Adesola, as a solo entry to Zura Hack: Beta Edition, in December 2026. ${brand.name} was built during the hackathon, on free tiers.`,
    ],
    link: { href: "/about", label: "About the project" },
  },
  {
    id: "open-source",
    question: "Is it open source?",
    answer: ["Yes. The code is on GitHub under the MIT licence, including the verdict rules and the tests that keep them honest."],
    link: { href: REPO_URL, label: "View the code on GitHub" },
  },
];

/** The four shown on the home page. */
export const FAQ_PREVIEW_IDS = ["storage", "how-it-decides", "wrong", "already-acted"] as const;

/** schema.org FAQPage structured data for /faq. */
export function faqStructuredData(items: readonly FaqItem[] = FAQ) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((q) => ({
      "@type": "Question",
      name: q.question,
      acceptedAnswer: { "@type": "Answer", text: q.answer.join("\n\n") },
    })),
  };
}

/** The structured data as JSON for a <script type="application/ld+json">: "<" escaped so no text can close the tag. */
export function faqJsonLd(items: readonly FaqItem[] = FAQ): string {
  return JSON.stringify(faqStructuredData(items)).replace(/</g, "\\u003c");
}
