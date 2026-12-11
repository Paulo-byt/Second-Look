/**
 * Canonical form of a message before anything reads it. Every quote and highlight
 * refers to this text, which is what the API returns as `message.text`.
 *
 * - NFKC folds look-alike forms such as full-width "ｈｔｔｐ" into plain ASCII.
 * - Zero-width and bidi control characters are removed. Scammers use them to hide links from filters.
 * - Line endings become "\n".
 */
const INVISIBLE = /[­᠎​-‏‪-‮⁠-⁤⁦-⁩﻿]/g;

export function normalizeMessage(text: string): string {
  return text.normalize("NFKC").replace(INVISIBLE, "").replace(/\r\n?/g, "\n").trim();
}

/**
 * Hyphen look-alikes a model may write when it transcribes a visible "-": soft hyphen,
 * hyphen, non-breaking hyphen, figure dash, en dash and minus sign. (Em dash is left alone:
 * it is real punctuation in prose.)
 */
const HYPHEN_LIKE = /[­‐-–−]/g;

export function foldHyphens(text: string): string {
  return text.replace(HYPHEN_LIKE, "-");
}

/**
 * Canonical form of text the model read from a screenshot. A screenshot can't carry hidden
 * characters, so a soft hyphen here is the model's rendering of a visible hyphen: keep it as
 * "-" instead of deleting it (which turned "bvn-update-portal" into "bvnupdateportal").
 */
export function normalizeTranscript(text: string): string {
  return normalizeMessage(foldHyphens(text.normalize("NFKC")));
}
