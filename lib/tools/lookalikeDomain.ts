import { domainToUnicode } from "node:url";
import { domainInfo, type DomainInfo } from "@/lib/net/domain";
import { OFFICIAL_SITES, officialOwnerOf, type OfficialEntry } from "@/lib/official/registry";
import { row } from "./deps";
import type { ToolMeta, ToolResult } from "./types";

/**
 * Does a link's domain imitate a known brand's official domain? Deterministic checks, each
 * naming the exact trick: look-alike characters (rn/m, 0/o, 1/l, Cyrillic or Greek letters,
 * punycode xn--), brand in a subdomain (dhl.com.secure-x.top), brand + word with hyphens
 * (dhl-delivery.top), one-letter typos (paypall), the brand name on another ending (dhl.top),
 * and the brand only in the path. Compares against data/official-sites.json only (rule b),
 * using each entry's curated brand tokens, never generic labels like "live" or "cloud".
 */
export const meta: ToolMeta = {
  id: "lookalike-domain",
  name: "Look-alike domain",
  kind: "fact",
  source: "Compared with official domains (curated list, Wikidata P856)",
};

/** Brand tokens that are also everyday words: amber unless the message claims to be that brand. */
const COMMON_WORDS = new Set(["apple", "amazon", "glo", "kuda"]);

/** Characters that look alike, mapped to one canonical letter. Hostnames are lower-case. */
const CONFUSABLE: Record<string, string> = {
  // digits and ASCII look-alikes ("i" and "l" fold together: a capital I looks like l)
  "0": "o", "1": "l", "i": "l", "|": "l", "!": "l", "3": "e", "5": "s", "$": "s", "@": "a", "4": "a", "7": "t", "8": "b", "9": "g",
  // Cyrillic
  "а": "a", "в": "b", "е": "e", "ё": "e", "к": "k", "м": "m", "н": "h", "о": "o", "р": "p", "с": "c", "т": "t", "у": "y", "х": "x",
  "ѕ": "s", "і": "l", "ї": "l", "ј": "j", "ԁ": "d", "ɡ": "g", "ԛ": "q", "ԝ": "w", "һ": "h", "ӏ": "l", "ո": "n", "ս": "u",
  // Greek
  "α": "a", "β": "b", "ε": "e", "ι": "l", "κ": "k", "ν": "v", "ο": "o", "ρ": "p", "τ": "t", "υ": "u", "χ": "x", "ω": "w", "η": "n",
  // Latin with marks
  "à": "a", "á": "a", "â": "a", "ã": "a", "ä": "a", "å": "a", "ç": "c", "è": "e", "é": "e", "ê": "e", "ë": "e", "ì": "l", "í": "l",
  "î": "l", "ï": "l", "ñ": "n", "ò": "o", "ó": "o", "ô": "o", "õ": "o", "ö": "o", "ù": "u", "ú": "u", "û": "u", "ü": "u", "ý": "y", "ÿ": "y",
  "ı": "l", "ł": "l", "ș": "s", "ț": "t",
};
const MULTI: Array<[RegExp, string]> = [
  [/rn/g, "m"],
  [/vv/g, "w"],
];

/** The shape a label is read as: look-alike letters folded together. */
export function skeleton(label: string): string {
  let s = [...label.normalize("NFKC").toLowerCase()].map((c) => CONFUSABLE[c] ?? c).join("");
  for (const [re, to] of MULTI) s = s.replace(re, to);
  return s.replace(/[^a-z0-9]/g, "");
}

/** Damerau-Levenshtein (optimal string alignment) distance. */
export function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** Characters that differ, for naming the swap: "('i' in place of 'l')". */
function swapNote(fake: string, real: string): string {
  const f = [...fake];
  const r = [...real];
  if (f.length === r.length) {
    const diffs: string[] = [];
    for (let i = 0; i < f.length; i++) if (f[i] !== r[i]) diffs.push(`'${f[i]}' in place of '${r[i]}'`);
    if (diffs.length && diffs.length <= 2) return ` (${diffs.join(", ")})`;
  }
  if (fake.includes("rn") && real.includes("m")) return " ('rn' in place of 'm')";
  if (fake.includes("vv") && real.includes("w")) return " ('vv' in place of 'w')";
  return "";
}

function scriptNote(unicode: string): string {
  const odd = [...new Set([...unicode].filter((c) => c.charCodeAt(0) > 127))];
  if (!odd.length) return "";
  const scripts = [...new Set(odd.map((c) => (/\p{Script=Cyrillic}/u.test(c) ? "Cyrillic" : /\p{Script=Greek}/u.test(c) ? "Greek" : "accented or non-Latin")))];
  return ` It uses ${scripts.join(" and ")} letters (${odd.map((c) => `'${c}'`).join(", ")}) that look like plain Latin ones.`;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export interface Trick {
  status: "red" | "amber";
  finding: string;
  brand: string;
}

/**
 * Finds the strongest trick, or null. Pure: no network.
 * `claimedBrand` is the brand the message says it's from, when known: an everyday-word brand
 * (apple, amazon) is only red when the message claims to be that brand.
 */
export function findTrick(rawHost: string, path = "", list: readonly OfficialEntry[] = OFFICIAL_SITES, claimedBrand?: string | null): Trick | null {
  const d: DomainInfo = domainInfo(rawHost);
  const shown = d.unicodeHost;
  if (d.isIp) {
    return { status: "amber", brand: "", finding: `The link uses a bare IP address (${d.host}) instead of a website name. Real companies almost never send links like this.` };
  }
  if (officialOwnerOf(d.host, list)) return null; // it IS an official domain: the official-site check covers it
  const site = d.siteLabel;
  const siteUnicode = domainToUnicode(site) || site;
  const sk = skeleton(siteUnicode);
  const where = d.registrable ?? d.host;
  const severity = (entry: OfficialEntry, token: string): "red" | "amber" =>
    COMMON_WORDS.has(token) && claimedBrand !== entry.name ? "amber" : "red";

  // 1. Look-alike characters, incl. punycode (xn--) and mixed scripts: dhI.com, paypa1.com, аpple.com
  for (const entry of list) {
    for (const token of entry.tokens) {
      if (token.length >= 3 && siteUnicode !== token && sk === skeleton(token)) {
        const domain = entry.domains.find((x) => domainInfo(x).siteLabel === token) ?? entry.domains[0];
        const punycode = site.startsWith("xn--") ? ` Its real (punycode) form is ${site}.` : "";
        return {
          status: "red",
          brand: entry.name,
          finding: `${shown} imitates ${domain} by swapping look-alike characters${swapNote(siteUnicode, token)}.${scriptNote(siteUnicode)}${punycode}`,
        };
      }
    }
  }

  // 2. The brand's domain or name in front of someone else's domain: paypal.com-us.x.com, dhl.secure-x.top
  const sub = d.subdomainLabels.join(".");
  if (sub) {
    for (const entry of list) {
      const domain = entry.domains.find((x) => new RegExp(`(^|[.-])${escapeRe(x)}([.-]|$)`).test(sub));
      const token = domain ? null : entry.tokens.find((tok) => sub.split(/[.-]/).includes(tok));
      if (domain || token) {
        const shownPart = domain ?? token!;
        return {
          status: domain ? "red" : severity(entry, token!),
          brand: entry.name,
          finding: `${shown} puts "${shownPart}" at the start of the address, but the real site is ${where}, which isn't ${entry.name}'s.`,
        };
      }
    }
  }

  // 3. Brand + words with hyphens: dhl-delivery.top, de-paypal-secure.example, support-coinbase-help.example
  const parts = site.split("-").filter(Boolean);
  if (parts.length > 1) {
    for (const entry of list) {
      const token = entry.tokens.find((tok) => parts.includes(tok));
      if (token) {
        return {
          status: severity(entry, token),
          brand: entry.name,
          finding: `${shown} adds words to the brand name "${token}", but it isn't ${entry.name}'s domain (${entry.domains[0]}).${d.sharedHost ? ` It's a page on ${d.sharedHost}, where anyone can publish.` : ""}`,
        };
      }
    }
  }

  // 4. The brand name on a different ending: dhl.top, paypal.shop
  for (const entry of list) {
    const token = entry.tokens.find((tok) => siteUnicode === tok);
    if (token) {
      return {
        status: "amber",
        brand: entry.name,
        finding: `${shown} uses the name "${token}" with a different ending. It isn't on our list of ${entry.name}'s domains (${entry.domains.slice(0, 3).join(", ")}).`,
      };
    }
  }

  // 5. One or two letters off a brand: paypall, gtbenk, coinbse.
  for (const entry of list) {
    for (const token of entry.tokens) {
      if (token.length < 6) continue;
      const dist = editDistance(sk, skeleton(token));
      if (dist === 1 || (dist === 2 && token.length >= 9)) {
        const domain = entry.domains.find((x) => domainInfo(x).siteLabel === token) ?? entry.domains[0];
        return {
          status: "red",
          brand: entry.name,
          finding: `${shown} is ${dist === 1 ? "one letter" : "two letters"} away from ${domain}${swapNote(siteUnicode, token)}. That's a common typo trick.`,
        };
      }
    }
  }

  // 6. Brand name glued to other words: mydhlapp, netflixsupport, binanceii (weaker: amber).
  // Short names (dhl, mtn, uba) turn up inside ordinary words, so they count only when the
  // message claims to be that brand.
  for (const entry of list) {
    const minLength = claimedBrand === entry.name ? 3 : 5;
    const token = entry.tokens.find((tok) => tok.length >= minLength && sk.includes(skeleton(tok)) && sk !== skeleton(tok));
    if (token) {
      return { status: "amber", brand: entry.name, finding: `${shown} contains the brand name "${token}", but it isn't ${entry.name}'s domain (${entry.domains[0]}).` };
    }
  }

  // 7. Brand only in the path: pay.example.com/paypal/login.html
  const pathTokens = path.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  for (const entry of list) {
    const token = entry.tokens.find((tok) => tok.length >= 4 && pathTokens.includes(tok));
    if (token) {
      return { status: "amber", brand: entry.name, finding: `The link mentions "${token}" in its path, but the site is ${where}, which isn't ${entry.name}'s.` };
    }
  }
  return null;
}

export function run(input: { url: string; host: string; claimedBrand?: string | null }, list: readonly OfficialEntry[] = OFFICIAL_SITES): ToolResult[] {
  const d = domainInfo(input.host);
  if (!d.isIp && officialOwnerOf(d.host, list)) return [];
  let path = "";
  try {
    const u = new URL(input.url);
    path = `${u.pathname}${u.search}`;
  } catch {
    /* no path */
  }
  const evidence = d.unicodeHost === d.host ? d.host : `${d.unicodeHost} (${d.host})`;
  const trick = findTrick(input.host, path, list, input.claimedBrand);
  if (!trick) {
    // Neutral: not resembling a listed brand says nothing about whether the site is honest.
    return [row(meta, { status: "unknown", finding: `${d.unicodeHost} doesn't imitate any of the ${list.length} brands on our list.`, evidence })];
  }
  return [row(meta, { status: trick.status, finding: trick.finding, evidence })];
}
