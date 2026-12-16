// Full ("max") metadata: real validity and line types. Server-only: never import this file from a client component.
import { findPhoneNumbersInText, parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/max";
import type { AmountFind, EmailFind, LinkFind, PhoneFind, UssdFind } from "./types";

/**
 * Deterministic pre-pass. Runs before the AI on the normalised message text and
 * never calls the network. Its finds are always kept when merged with the AI's.
 */
export interface RegexFinds {
  links: LinkFind[];
  emails: EmailFind[];
  phoneNumbers: PhoneFind[];
  ussdCodes: UssdFind[];
  amounts: AmountFind[];
  /** Default phone region used: inferred from the text, else NG. */
  region: CountryCode;
}

// ---------------------------------------------------------------- links

const GTLDS =
  "com net org edu gov mil int info biz name pro xyz top online site shop store app dev ai io co me tv cc club live link click buzz icu vip win bid loan loans work support help services service email page website web space fun cloud mobi asia tech blog news today world global life digital network center company group solutions agency finance financial bank money cash credit pay claims gift gifts free promo sale deals best bet casino game games lol fyi wang ren xin kim ink rest monster cyou sbs cfd quest beauty hair skin lat bond autos homes mom men ltd llc inc gdn cam uno one zone review science party trade date download racing accountant faith cricket stream webcam host press tips plus cool ninja rocks guru expert city town fit run onion example invalid";
const CCTLDS =
  "ac ad ae af ag ai al am ao aq ar as at au aw ax az ba bb bd be bf bg bh bi bj bm bn bo br bs bt bw by bz ca cd cf cg ch ci ck cl cm cn cr cu cv cw cx cy cz de dj dk dm do dz ec ee eg er es et eu fi fj fk fm fo fr ga gb gd ge gf gg gh gi gl gm gn gp gq gr gs gt gu gw gy hk hm hn hr ht hu id ie il im in iq ir is it je jm jo jp ke kg kh ki km kn kp kr kw ky kz la lb lc li lk lr ls lt lu lv ly ma mc md mg mh mk ml mm mn mo mp mq mr ms mt mu mv mw mx my mz na nc ne nf ng ni nl no np nr nu nz om pa pe pf pg ph pk pl pm pn pr ps pt pw py qa re ro rs ru rw sa sb sc sd se sg sh si sk sl sm sn so sr ss st su sv sx sy sz tc td tf tg th tj tk tl tm tn to tr tt tw tz ua ug uk us uy uz va vc ve vg vi vn vu wf ws ye yt za zm zw";
const TLDS = [...new Set(`${GTLDS} ${CCTLDS}`.split(" "))].sort((a, b) => b.length - a.length);

/** A dot, or an obfuscated dot: [.] (.) {.} [dot] (dot) " dot " " . " */
const DOT = String.raw`(?:\s?[\[({]\s?(?:\.|dot)\s?[\])}]\s?|\s+dot\s+|\s\.\s|\.)`;
const LABEL = String.raw`[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?`;
const SCHEME = String.raw`(?:h(?:tt|xx|\*\*)ps?|ftp)(?:\[:\]|:)\/\/`;
const HOST = String.raw`${LABEL}(?:${DOT}${LABEL})*${DOT}(?:${TLDS.join("|")})(?![\p{L}\p{N}-])`;
const IP = String.raw`\d{1,3}(?:${DOT}\d{1,3}){3}`;
const PATH = String.raw`(?::\d{2,5})?(?:[/?#][^\s<>"'“”‘’]*)?`;
const LINK_RE = new RegExp(
  String.raw`(?<![\p{L}\p{N}@._-])(?:${SCHEME}(?:${HOST}|${IP})|(?:www${DOT})?${HOST})${PATH}`,
  "giu",
);

const TRAILING = /[.,;:!?'"»”’…]+$/u;

function trimLink(raw: string): string {
  let s = raw.replace(TRAILING, "");
  // Drop an unbalanced closing bracket, e.g. "(see example.com)".
  for (const [open, close] of [["(", ")"], ["[", "]"], ["{", "}"]]) {
    while (s.endsWith(close) && s.split(open).length < s.split(close).length) s = s.slice(0, -1).replace(TRAILING, "");
  }
  return s;
}

/** Turns an obfuscated link into its plain form. Never fetches anything. */
export function deobfuscateLink(raw: string): string {
  return raw
    .replace(/\s?[\[({]\s?(?:\.|dot)\s?[\])}]\s?/giu, ".")
    .replace(/\s+dot\s+/giu, ".")
    .replace(/\s\.\s/gu, ".")
    .replace(/\[:\]/g, ":")
    .replace(/^h(?:xx|\*\*)p/i, "http");
}

export function hostOf(url: string): string {
  return url
    .replace(/^[a-z]+:\/\//i, "")
    .split(/[/?#:]/)[0]
    .toLowerCase()
    .replace(/^www\./, "");
}

function looksLikeSentenceBreak(raw: string): boolean {
  // "blocked.Click here" is two sentences, not the domain blocked.click.
  const m = /^([\p{L}\p{N}-]+)\.([\p{Lu}][\p{Ll}]+)$/u.exec(raw);
  return !!m && /\p{Ll}$/u.test(m[1]);
}

export function findLinks(text: string, exclude: ReadonlyArray<[number, number]> = []): LinkFind[] {
  const out: LinkFind[] = [];
  const seen = new Set<string>();
  for (const m of text.matchAll(LINK_RE)) {
    const start = m.index ?? 0;
    if (exclude.some(([a, b]) => start >= a && start < b)) continue;
    const raw = trimLink(m[0]);
    if (!raw || looksLikeSentenceBreak(raw)) continue;
    const url = deobfuscateLink(raw);
    const host = hostOf(url);
    const key = url.toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/^www\./, "");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ raw, url, host, obfuscated: url.toLowerCase() !== raw.toLowerCase(), source: "regex" });
  }
  return out;
}

// ---------------------------------------------------------------- emails

const EMAIL_RE =
  /(?<![\p{L}\p{N}._%+-])([\p{L}\p{N}._%+-]+)(?:@|\s?\[at\]\s?|\s?\(at\)\s?)((?:[\p{L}\p{N}-]+(?:\.|\[\.\]))+\p{L}{2,})(?![\p{L}\p{N}-])/giu;

function emailSpans(text: string): Array<[number, number]> {
  return [...text.matchAll(EMAIL_RE)].map((m) => [m.index ?? 0, (m.index ?? 0) + m[0].length]);
}

export function findEmails(text: string): EmailFind[] {
  const out: EmailFind[] = [];
  for (const m of text.matchAll(EMAIL_RE)) {
    const domain = m[2].replace(/\[\.\]/g, ".").toLowerCase();
    const address = `${m[1].toLowerCase()}@${domain}`;
    if (out.some((e) => e.address === address)) continue;
    out.push({ raw: m[0], address, domain, source: "regex" });
  }
  return out;
}

// ---------------------------------------------------------------- phones

const REGION_SIGNALS: Array<[RegExp, CountryCode]> = [
  [/₦|\bNGN\b|\bnaira\b|\bBVN\b|\bNIN\b|\bopay\b|\bpalmpay\b|\bmoniepoint\b|\+234/i, "NG"],
  [/£|\bGBP\b|\+44/i, "GB"],
  [/\bKSh\b|\bKES\b|\bm-?pesa\b|\+254/i, "KE"],
  [/GH₵|\bGHS\b|\bcedis?\b|\+233/i, "GH"],
  [/\bZAR\b|\brand\b|\+27/i, "ZA"],
  [/₹|\bINR\b|\+91/i, "IN"],
];

/** Default phone region from signals in the text; falls back to NG. */
export function inferRegion(text: string): CountryCode {
  for (const [re, region] of REGION_SIGNALS) if (re.test(text)) return region;
  return "NG";
}

const LOOSE_PHONE_RE = /(?<![\p{L}\p{N}+])(?:\+\d{1,3}[\s.-]?|0)\d{2,4}(?:[\s.-]?\d{2,4}){2,4}(?![\p{L}\p{N}])/gu;

/**
 * Phone numbers in the text. `exclude` spans (e.g. USSD codes) are skipped: the number inside
 * **21*08031234567# is part of a dial code, which the USSD check describes, not a number to call.
 */
export function findPhones(text: string, region: CountryCode, exclude: Array<[number, number]> = []): PhoneFind[] {
  const out: PhoneFind[] = [];
  const spans: Array<[number, number]> = [...exclude];
  const inExcluded = (a: number, b: number) => exclude.some(([x, y]) => a < y && b > x);
  for (const f of findPhoneNumbersInText(text, { defaultCountry: region })) {
    const e164 = f.number.number as string;
    if (inExcluded(f.startsAt, f.endsAt)) continue;
    spans.push([f.startsAt, f.endsAt]);
    if (out.some((p) => p.e164 === e164)) continue;
    out.push({
      raw: text.slice(f.startsAt, f.endsAt),
      e164,
      country: f.number.country ?? null,
      valid: true,
      source: "regex",
    });
  }
  // Numbers libphonenumber won't validate (wrong length, unassigned ranges) are still worth showing.
  for (const m of text.matchAll(LOOSE_PHONE_RE)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    const digits = m[0].replace(/\D/g, "");
    if (digits.length < 9 || digits.length > 15) continue;
    if (spans.some(([a, b]) => start < b && end > a)) continue;
    const parsed = parsePhoneNumberFromString(m[0], region);
    const e164 = parsed?.isPossible() ? (parsed.number as string) : null;
    if (e164 && out.some((p) => p.e164 === e164)) continue;
    out.push({ raw: m[0], e164, country: e164 ? (parsed?.country ?? null) : null, valid: false, source: "regex" });
  }
  return out;
}

// ---------------------------------------------------------------- USSD codes

/** *123#, *20232*2#, **21*+2348031234567#, *#21#, ##002# */
const USSD_RE = /(?<![\p{L}\p{N}*#+])(?:\*\*|\*#|##|\*|#)\d{1,6}(?:\*[\d+]{1,20})*#(?![\p{L}\p{N}#*])/gu;

/** Where each USSD code sits in the text, as [start, end) spans. */
export function ussdSpans(text: string): Array<[number, number]> {
  return [...text.matchAll(USSD_RE)].map((m) => [m.index ?? 0, (m.index ?? 0) + m[0].length]);
}

export function findUssd(text: string): UssdFind[] {
  const out: UssdFind[] = [];
  for (const m of text.matchAll(USSD_RE)) {
    const code = m[0].replace(/\s+/g, "");
    if (out.some((u) => u.code === code)) continue;
    out.push({ raw: m[0], code, source: "regex" });
  }
  return out;
}

// ---------------------------------------------------------------- amounts

const CURRENCY_CODES: Array<[RegExp, string]> = [
  [/^(₦|NGN|N|naira)$/i, "NGN"],
  [/^(US\$|\$|USD|dollars?)$/i, "USD"],
  [/^(€|EUR|euros?)$/i, "EUR"],
  [/^(£|GBP|pounds?)$/i, "GBP"],
  [/^(GH₵|GHS|cedis?)$/i, "GHS"],
  [/^(KSh|KES|shillings?)$/i, "KES"],
  [/^(R|ZAR|rand)$/i, "ZAR"],
  [/^(₹|INR)$/i, "INR"],
];

const NUM = String.raw`\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?`;
const MULT = String.raw`(?:\s?(k|m|bn|million|thousand|billion)(?![\p{L}]))?`;
const PREFIX = String.raw`(₦|NGN|US\$|\$|USD|€|EUR|£|GBP|GH₵|GHS|KSh|KES|ZAR|₹|INR|N(?=\s?\d)|R(?=\s?\d))`;
const SUFFIX = String.raw`(naira|NGN|dollars?|USD|euros?|EUR|pounds?|GBP|cedis?|GHS|shillings?|KES|rand|ZAR)`;

const AMOUNT_PATTERNS: RegExp[] = [
  new RegExp(String.raw`(?<![\p{L}\p{N}])${PREFIX}\s?(${NUM})${MULT}`, "giu"),
  new RegExp(String.raw`(?<![\p{L}\p{N}$₦€£.,])(${NUM})${MULT}\s?${SUFFIX}(?![\p{L}])`, "giu"),
  new RegExp(String.raw`(?<![\p{L}\p{N}$₦€£.,])(\d+(?:\.\d+)?)\s?(k)(?![\p{L}\p{N}])`, "giu"),
];

const MULTIPLIER: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6, bn: 1e9, billion: 1e9 };

function currencyCode(token: string | undefined): string | null {
  if (!token) return null;
  for (const [re, code] of CURRENCY_CODES) if (re.test(token.trim())) return code;
  return null;
}

function toValue(num: string, mult: string | undefined): number {
  const n = Number(num.replace(/,/g, ""));
  return mult ? Math.round(n * (MULTIPLIER[mult.toLowerCase()] ?? 1) * 100) / 100 : n;
}

export function findAmounts(text: string): AmountFind[] {
  const out: Array<AmountFind & { start: number; end: number }> = [];
  AMOUNT_PATTERNS.forEach((re, i) => {
    for (const m of text.matchAll(re)) {
      const start = m.index ?? 0;
      const end = start + m[0].length;
      if (out.some((a) => start < a.end && end > a.start)) continue;
      let currency: string | null = null;
      let value: number;
      if (i === 0) {
        currency = currencyCode(m[1]);
        value = toValue(m[2], m[3]);
      } else if (i === 1) {
        value = toValue(m[1], m[2]);
        currency = currencyCode(m[3]);
      } else {
        value = toValue(m[1], m[2]);
      }
      out.push({ raw: m[0].trim(), currency, value, source: "regex", start, end });
    }
  });
  return out.sort((a, b) => a.start - b.start).map((a) => ({ raw: a.raw, currency: a.currency, value: a.value, source: a.source }));
}

// ---------------------------------------------------------------- all

export function regexPrepass(text: string, region: CountryCode = inferRegion(text)): RegexFinds {
  // A domain inside an email address is not a separate link.
  const links = findLinks(text, emailSpans(text));
  return {
    links,
    emails: findEmails(text),
    phoneNumbers: findPhones(text, region, ussdSpans(text)),
    ussdCodes: findUssd(text),
    amounts: findAmounts(text),
    region,
  };
}
