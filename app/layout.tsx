import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import { brand } from "@/lib/brand";
import { siteUrl } from "@/lib/site";
import "./globals.css";

const geist = Geist({ variable: "--font-geist", subsets: ["latin"], display: "swap" });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"], display: "swap" });
const instrumentSerif = Instrument_Serif({
  variable: "--font-instrument-serif",
  subsets: ["latin"],
  weight: "400",
  style: "italic",
  display: "swap",
});

const title = `${brand.name}: ${brand.tagline}`;
const social = "Paste a suspicious message or upload a screenshot. An AI agent checks it against real sources and shows you the evidence. Free, on the web and Telegram.";

/** Open Graph / X images come from app/opengraph-image.png and app/twitter-image.png (scripts/render-assets.mjs). */
export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: title, template: `%s · ${brand.name}` },
  description: brand.description,
  applicationName: brand.name,
  alternates: { canonical: "/" },
  openGraph: { type: "website", siteName: brand.name, title, description: social, url: "/", locale: "en" },
  twitter: { card: "summary_large_image", title, description: social },
  robots: { index: true, follow: true },
};

const ANNOUNCE_SCRIPT = `try{if(localStorage.getItem("sl-announce-dismissed"))document.documentElement.dataset.announce="off"}catch(e){}`;

export const viewport: Viewport = {
  themeColor: "#0B0C0E",
  colorScheme: "dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geist.variable} ${geistMono.variable} ${instrumentSerif.variable}`} suppressHydrationWarning>
      <head>
        {/* Before first paint: keep a dismissed announcement bar hidden (no layout shift). */}
        <script dangerouslySetInnerHTML={{ __html: ANNOUNCE_SCRIPT }} />
      </head>
      <body className="min-h-dvh">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-button focus:bg-text focus:px-4 focus:py-3 focus:text-bg"
        >
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
