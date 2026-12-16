import { REPO_URL } from "@/lib/site";

/** The nav's four quiet links. */
export const NAV_LINKS = [
  { href: "/how-it-works", label: "How it works" },
  { href: "/scams", label: "Scam guide" },
  { href: "/faq", label: "FAQ" },
  { href: "/#telegram", label: "Telegram" },
] as const;

export type FooterLink = { href: string; label: string; external?: boolean };

export function footerColumns(bot: string | null): Array<{ title: string; links: FooterLink[] }> {
  return [
    {
      title: "Product",
      links: [
        { href: "/#check", label: "Check a message" },
        ...(bot ? [{ href: `https://t.me/${bot}`, label: "Telegram bot", external: true }] : []),
        { href: "/how-it-works", label: "How it works" },
        { href: "/#limits", label: "Honest limits" },
      ],
    },
    {
      title: "Learn",
      links: [
        { href: "/scams", label: "Scam guide" },
        { href: "/faq", label: "FAQ" },
        { href: "/faq#already-acted", label: "I already clicked or paid" },
      ],
    },
    {
      title: "Project",
      links: [
        { href: "/about", label: "About" },
        { href: "/privacy", label: "Privacy" },
        { href: REPO_URL, label: "GitHub", external: true },
        { href: "/styleguide", label: "Design system" },
      ],
    },
  ];
}
