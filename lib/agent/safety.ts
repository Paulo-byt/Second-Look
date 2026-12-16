import type { Verdict } from "@/lib/check/types";

/**
 * Wording checks for anything the model writes that a user will see (explanation, what to do,
 * the agent's reasons). Rule c: never "safe", "legit", "genuine" or a guarantee, in any language
 * the model may answer in. "Safe Browsing" (Google's product name) is allowed.
 */
const BANNED: RegExp[] = [
  // English
  /\bsafe(ly|ty)?\b/i,
  /\blegit(imate|imately)?\b/i,
  /\bgenuine(ly)?\b/i,
  /\bguarantee[sd]?\b/i,
  /\bauthentic\b/i,
  /\btrust(worthy|ed sender)\b/i,
  /\bnothing to worry\b/i,
  /\b100 ?%/,
  /\bdefinitely real\b/i,
  // Nigerian Pidgin
  /\bno wahala\b/i,
  /\bno shaking\b/i,
  /\bnothing dey wrong\b/i,
  /\bna original\b/i,
  /\be (dey )?real\b/i,
  // French
  /(^|[^\p{L}])sûre?(?![\p{L}])/iu,
  /\bsans danger\b/i,
  /\bl[ée]gitime\b/i,
  /\bauthentique\b/i,
  /\bgaranti/i,
  // Spanish / Portuguese
  /\bseguro\b/i,
  /\blegítim[oa]\b/i,
  /\bgarantizad[oa]\b/i,
  // Hausa, Yoruba, Igbo, Swahili: "safe / no danger"
  /\blafiya lau\b/i,
  /\bbabu matsala\b/i,
  /\bkò léwu\b/i,
  /\bodighi nsogbu\b/i,
  /\bsalama\b/i,
];

/** Words the model is told never to use (also listed in the explanation prompt). */
export const BANNED_WORDS_FOR_PROMPT =
  '"safe", "legit", "legitimate", "genuine", "guaranteed", "authentic", "100%", "nothing to worry"; Pidgin "no wahala", "no shaking", "e real", "na original"; and their equivalents in any other language (e.g. "sûr", "sans danger", "légitime", "seguro")';

/**
 * Describing an investment lure ("it promises guaranteed returns") names the scam's claim; it is
 * never a promise to the reader. Only these exact phrases are let through.
 */
const LURE_PHRASE = /\bguaranteed\s+(?:daily\s+|weekly\s+|monthly\s+|fixed\s+|high\s+)?(?:returns?|profits?|income|earnings|payouts?|interest)\b/gi;

export function isUnsafeText(text: string): boolean {
  const t = text.replace(/\bSafe Browsing\b/g, "").replace(LURE_PHRASE, "");
  return BANNED.some((re) => re.test(t));
}

/** Text that says the message IS a scam. */
const CALLS_SCAM = [
  /\b(is|it's|this is|looks like|na|be|clearly|definitely|certainly)\s+(a\s+|an\s+)?(clear\s+)?(scam|fraud|fake|phishing)\b/i,
  /\b(scam|fraud|419)\s+message\b/i,
  /\bna (scam|fake|419|wayo)\b/i,
];
/** Text that says it is NOT a scam / is fine. */
const CALLS_FINE = [
  /\b(not|isn't|is not|no be|nor be|never)\s+(a\s+|an\s+)?(scam|fraud|fake)\b/i,
  /\bnothing (suspicious|wrong)\b/i,
  /\bno (need|reason) to worry\b/i,
  /\byou can trust\b/i,
];

/** True when the text contradicts the code's verdict. */
export function contradictsVerdict(text: string, verdict: Verdict): boolean {
  if (verdict === "likely_scam" || verdict === "suspicious") return CALLS_FINE.some((re) => re.test(text));
  return CALLS_SCAM.some((re) => re.test(text)) || CALLS_FINE.some((re) => re.test(text));
}
