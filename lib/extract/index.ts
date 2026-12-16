import { stripScreenshotChrome } from "./chrome";
import { defaultAiDeps, runAiExtraction, type AiDeps } from "./gemini";
import { mergeExtraction, regexOnlyClaims } from "./merge";
import { normalizeMessage, normalizeTranscript } from "./normalize";
import { regexPrepass } from "./regex";
import type { AiExtraction } from "./schema";
import type { Extraction } from "./types";

export interface ExtractInput {
  text?: string;
  /** Screenshot as base64 plus its MIME type. */
  image?: { data: string; mimeType: string };
}

/**
 * Reads one message: regex pre-pass, then one Gemini call (with fallback), merged.
 * Runs in memory only. Nothing here stores or logs the message (rule d).
 */
export async function extractMessage(input: ExtractInput, deps: AiDeps = defaultAiDeps()): Promise<Extraction> {
  const pasted = input.text ? normalizeMessage(input.text) : "";
  const textSource = input.image ? (pasted ? "text+screenshot" : "screenshot") : "text";

  // Text: the deterministic pass runs first and stands on its own if the AI fails.
  const prePass = pasted ? regexPrepass(pasted) : null;
  const ai = await runAiExtraction({ text: pasted || undefined, image: input.image }, deps);

  if (!ai.ok) {
    const finds = prePass ?? regexPrepass("");
    return {
      messageText: pasted,
      source: textSource,
      claims: regexOnlyClaims(finds),
      highlights: [],
      aiStatus: ai.failure === "quota" ? "limit" : "busy",
      model: null,
      droppedQuotes: 0,
      aiFailures: ai.failures,
    };
  }

  // Screenshot: the text to search is what the model read from the image.
  let messageText = pasted;
  let data = ai.data;
  if (input.image) {
    // Phone interface text (status bar, timestamps, "Tap to load preview"...) is removed before
    // anything reads it; quotes are then checked against the cleaned text.
    const read = stripScreenshotChrome(normalizeTranscript(ai.data.extractedText ?? ""));
    messageText = [pasted, read].filter(Boolean).join("\n\n");
    data = foldQuotes(ai.data, messageText);
  }
  const finds = input.image ? regexPrepass(messageText) : prePass!;
  const { claims, highlights, droppedQuotes } = mergeExtraction(messageText, finds, data);

  return { messageText, source: textSource, claims, highlights, aiStatus: "ok", model: ai.model, droppedQuotes, aiFailures: ai.failures };
}

/**
 * The transcript had its hyphen look-alikes folded to "-", so the model's quotes need the
 * same folding to stay exact substrings. A quote that already matches is left as it is.
 */
function foldQuotes(data: AiExtraction, text: string): AiExtraction {
  const fit = (s: string) => (text.includes(s) ? s : normalizeTranscript(s));
  return {
    ...data,
    links: data.links.map(fit),
    phoneNumbers: data.phoneNumbers.map(fit),
    ussdCodes: data.ussdCodes.map(fit),
    emails: data.emails.map(fit),
    amounts: data.amounts.map((a) => ({ ...a, text: fit(a.text) })),
    patterns: data.patterns.map((p) => ({ ...p, quote: fit(p.quote) })),
    highlights: data.highlights.map((h) => ({ ...h, quote: fit(h.quote) })),
  };
}

export type { Extraction } from "./types";
