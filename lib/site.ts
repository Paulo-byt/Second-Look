/**
 * The site's public URL, for absolute links (Open Graph images, the bot's /start message, the
 * Telegram webhook). NEXT_PUBLIC_SITE_URL wins; on Vercel the production domain is set
 * automatically (VERCEL_PROJECT_PRODUCTION_URL); locally it's the dev server.
 */
export function siteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return `https://${vercel.replace(/\/+$/, "")}`;
  return "http://localhost:3000";
}

/** The Telegram bot's username (public), without "@", or null when not set. */
export function botUsername(): string | null {
  const u = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME?.trim().replace(/^@/, "");
  return u && /^[A-Za-z0-9_]{5,32}$/.test(u) ? u : null;
}

/** The production site, as printed on share cards (never localhost). */
export const PUBLIC_SITE_URL = "https://getsecond-look.vercel.app";
/** Where the code lives (MIT licence). */
export const REPO_URL = "https://github.com/Paulo-byt/Second-Look";

/** Dispatched on window by the nav's "Check a message": the checker scrolls into view and takes focus. */
export const FOCUS_CHECKER_EVENT = "second-look:focus-checker";
