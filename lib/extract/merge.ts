import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/max";
import type { Highlight } from "@/lib/check/types";
import { deobfuscateLink, findPhones, hostOf, ussdSpans, type RegexFinds } from "./regex";
import type { AiExtraction } from "./schema";
import type { AmountFind, Claims, EmailFind, LinkFind, PatternFind, PhoneFind, UssdFind } from "./types";

const MAX_HIGHLIGHTS = 10;
const MAX_QUOTE = 300;

const squash = (s: string) => deobfuscateLink(s).toLowerCase().replace(/\s+/g, "");
const digits = (s: string) => s.replace(/\D/g, "");
const linkKey = (url: string) => squash(url).replace(/^[a-z]+:\/\//, "").replace(/^www\./, "").replace(/\/$/, "");

function mergeLinks(text: string, regex: LinkFind[], ai: string[]): LinkFind[] {
  const out = regex.map((l) => ({ ...l }));
  const haystack = squash(text);
  for (const raw of ai) {
    const url = deobfuscateLink(raw.trim());
    const key = linkKey(url);
    if (!key) continue;
    const match = out.find((l) => linkKey(l.url) === key || linkKey(l.url).startsWith(key) || key.startsWith(linkKey(l.url)));
    if (match) {
      if (match.source === "regex") match.source = "both";
      continue;
    }
    // AI-only links must really be in the message: no invented evidence (rule g).
    if (!haystack.includes(key)) continue;
    out.push({ raw: text.includes(raw) ? raw : url, url, host: hostOf(url), obfuscated: url !== raw, source: "ai" });
  }
  return out;
}

function mergePhones(text: string, regex: PhoneFind[], ai: string[], region: CountryCode, aiRegion: string | null): PhoneFind[] {
  const out = regex.map((p) => ({ ...p }));
  // A clear country hint from the AI can reveal local-format numbers the default region missed.
  const ussd = ussdSpans(text);
  if (aiRegion && aiRegion !== region) {
    for (const p of findPhones(text, aiRegion as CountryCode, ussd)) {
      if (p.e164 && !out.some((o) => o.e164 === p.e164 || digits(o.raw) === digits(p.raw))) out.push(p);
    }
  }
  // Digits inside dial codes don't count: the USSD check covers a number in **21*<number>#.
  let outsideUssd = text;
  for (const [a, b] of ussd) outsideUssd = outsideUssd.slice(0, a) + " ".repeat(b - a) + outsideUssd.slice(b);
  const textDigits = digits(outsideUssd);
  for (const raw of ai) {
    const parsed = parsePhoneNumberFromString(raw, (aiRegion as CountryCode) || region);
    const e164 = parsed?.isPossible() ? (parsed.number as string) : null;
    const match = out.find((p) => (e164 && p.e164 === e164) || digits(p.raw) === digits(raw));
    if (match) {
      if (match.source === "regex") match.source = "both";
      continue;
    }
    if (digits(raw).length < 7 || !textDigits.includes(digits(raw))) continue;
    out.push({ raw, e164, country: parsed?.country ?? null, valid: !!parsed?.isValid(), source: "ai" });
  }
  return out;
}

function mergeEmails(text: string, regex: EmailFind[], ai: string[]): EmailFind[] {
  const out = regex.map((e) => ({ ...e }));
  const lower = text.toLowerCase();
  for (const raw of ai) {
    const address = raw.trim().toLowerCase();
    const match = out.find((e) => e.address === address);
    if (match) {
      if (match.source === "regex") match.source = "both";
      continue;
    }
    if (!address.includes("@") || !lower.includes(address)) continue;
    out.push({ raw, address, domain: address.split("@")[1], source: "ai" });
  }
  return out;
}

function mergeUssd(text: string, regex: UssdFind[], ai: string[]): UssdFind[] {
  const out = regex.map((u) => ({ ...u }));
  const squashed = text.replace(/\s+/g, "");
  for (const raw of ai) {
    const code = raw.replace(/\s+/g, "");
    if (!/^[*#][\d*#+]*#$/.test(code)) continue;
    const match = out.find((u) => u.code === code);
    if (match) {
      if (match.source === "regex") match.source = "both";
      continue;
    }
    // AI-only codes must really be in the message (rule g).
    if (!squashed.includes(code)) continue;
    out.push({ raw: text.includes(raw) ? raw : code, code, source: "ai" });
  }
  return out;
}

function mergeAmounts(text: string, regex: AmountFind[], ai: AiExtraction["amounts"]): AmountFind[] {
  const out = regex.map((a) => ({ ...a }));
  for (const a of ai) {
    const raw = a.text.trim();
    const match = out.find((r) => r.raw === raw || (r.value !== null && r.value === a.value && (!r.currency || r.currency === a.currency)));
    if (match) {
      if (match.source === "regex") match.source = "both";
      // The AI can tell what currency "45k" is from context; the regex can't.
      if (!match.currency && a.currency && /^[A-Z]{3}$/.test(a.currency)) match.currency = a.currency;
      continue;
    }
    if (!raw || !text.includes(raw)) continue;
    out.push({ raw, currency: a.currency && /^[A-Z]{3}$/.test(a.currency) ? a.currency : null, value: a.value, source: "ai" });
  }
  return out;
}

/** Tool id of the evidence row a highlight belongs to, when it can be told from the text. */
function evidenceRefFor(quote: string, claims: Claims): string | undefined {
  const q = quote.toLowerCase();
  if (claims.links.some((l) => q.includes(l.raw.toLowerCase()) || l.raw.toLowerCase().includes(q))) return "link-follower";
  if (claims.ussdCodes.some((u) => q.includes(u.raw.toLowerCase()))) return "ussd-code";
  if (claims.phoneNumbers.some((p) => q.includes(p.raw.toLowerCase()))) return "phone-number";
  if (claims.patterns.some((p) => q.includes(p.quote.toLowerCase()) || p.quote.toLowerCase().includes(q))) return "warning-patterns";
  return undefined;
}

/** Keeps only highlights whose quote is an exact substring of the message. */
export function validHighlights(text: string, highlights: AiExtraction["highlights"], claims: Claims): Highlight[] {
  const out: Highlight[] = [];
  for (const h of highlights) {
    const quote = h.quote;
    if (!quote.trim() || quote.length > MAX_QUOTE || !text.includes(quote)) continue;
    if (out.some((o) => o.quote === quote)) continue;
    const reason = h.reason.trim().slice(0, 80) || (h.status === "red" ? "Red flag" : "Warning sign");
    const evidenceRef = evidenceRefFor(quote, claims);
    out.push({ quote, status: h.status, reason, ...(evidenceRef ? { evidenceRef } : {}) });
    if (out.length === MAX_HIGHLIGHTS) break;
  }
  return out;
}

const LANG_RE = /^[a-z]{2,3}$/;

/** Merges the AI's reading with the regex finds. Regex finds are never dropped. */
export function mergeExtraction(
  text: string,
  finds: RegexFinds,
  ai: AiExtraction,
): { claims: Claims; highlights: Highlight[]; droppedQuotes: number } {
  const country = ai.claimedSender.countryHint?.trim().toUpperCase() ?? null;
  const countryHint = country && /^[A-Z]{2}$/.test(country) ? country : null;
  const patterns: PatternFind[] = [];
  for (const p of ai.patterns) {
    if (p.quote.trim() && p.quote.length <= MAX_QUOTE && text.includes(p.quote) && !patterns.some((x) => x.type === p.type && x.quote === p.quote)) {
      patterns.push({ type: p.type, quote: p.quote });
    }
  }
  const language = ai.language.trim().toLowerCase();
  const claims: Claims = {
    language: LANG_RE.test(language) ? language : "und",
    channelGuess: ai.channelGuess,
    claimKind: ai.claimKind,
    claimedSender: {
      name: ai.claimedSender.name?.trim().slice(0, 80) || null,
      type: ai.claimedSender.type,
      countryHint,
    },
    links: mergeLinks(text, finds.links, ai.links),
    phoneNumbers: mergePhones(text, finds.phoneNumbers, ai.phoneNumbers, finds.region, countryHint),
    ussdCodes: mergeUssd(text, finds.ussdCodes, ai.ussdCodes),
    emails: mergeEmails(text, finds.emails, ai.emails),
    amounts: mergeAmounts(text, finds.amounts, ai.amounts),
    requestedActions: [...new Set(ai.requestedActions)],
    patterns,
  };
  // Diagnostics: quotes the model returned that aren't exact substrings (never shown).
  const droppedQuotes = [...ai.highlights, ...ai.patterns].filter((q) => !text.includes(q.quote)).length;
  return { claims, highlights: validHighlights(text, ai.highlights, claims), droppedQuotes };
}

/**
 * Claims from the regex pass alone, for when the AI is busy. Sender, language,
 * requested actions and patterns need the AI, so they are left unknown, not guessed.
 */
export function regexOnlyClaims(finds: RegexFinds): Claims {
  return {
    language: "und",
    channelGuess: "unknown",
    claimKind: null,
    claimedSender: { name: null, type: "unknown", countryHint: null },
    links: finds.links,
    phoneNumbers: finds.phoneNumbers,
    ussdCodes: finds.ussdCodes,
    emails: finds.emails,
    amounts: finds.amounts,
    requestedActions: [],
    patterns: [],
  };
}
