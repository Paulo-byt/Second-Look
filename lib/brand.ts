/**
 * Single source of truth for product naming. Rename the product here only.
 */
export const brand = {
  name: "Second Look",
  tagline: "Don't guess. Take a second look.",
  /** The phrase of the tagline set in the italic serif accent. Must be a suffix of `tagline`. */
  taglineAccent: "second look.",
  /** The hero's subhead: two lines at most. */
  subhead: "Paste a suspicious message or screenshot. An AI agent checks it against real sources and shows the evidence.",
  description:
    "Paste a suspicious text, email or DM, or upload a screenshot. An AI agent checks what it claims against real sources and shows you the evidence.",
} as const;

/** Splits the tagline into the plain lead and the accented ending. */
export function splitTagline(tagline: string = brand.tagline, accent: string = brand.taglineAccent) {
  if (accent && tagline.endsWith(accent)) {
    return { lead: tagline.slice(0, tagline.length - accent.length), accent };
  }
  return { lead: tagline, accent: "" };
}
