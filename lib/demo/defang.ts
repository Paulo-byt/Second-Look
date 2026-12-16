/**
 * Defanging for committed files: real phishing URLs are stored as hxxps://evil[.]com so they
 * can never be clicked, and refanged only in memory at run time. Reversible: any "[.]" or
 * "hxxp" already in the text (e.g. a message that obfuscates its own link) is escaped first,
 * so refang(defang(s)) === s exactly. Pure functions, safe in the browser.
 */
/** A dot inside a host-like token: followed by a letter, e.g. "dhl.com" (not "45.00"). */
const HOST_DOT = /([\p{L}\p{N}-])\.(?=\p{L})/gu;

export function defang(s: string): string {
  return s
    .replace(/\[\.\]/g, "[[.]]") // escape existing "[.]"
    .replace(/\bhxx(x*)p/g, (_m, xs: string) => `hxx${xs}xp`) // escape existing "hxxp"
    .replace(/\bhttp/g, "hxxp")
    .replace(HOST_DOT, "$1[.]");
}

export function refang(s: string): string {
  return s
    .replace(/(?<!\[)\[\.\](?!\])/g, ".")
    .replace(/\[\[\.\]\]/g, "[.]")
    .replace(/\bhxxp/g, "http")
    .replace(/\bhxx(x+)p/g, (_m, xs: string) => `hxx${xs.slice(1)}p`);
}

type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

function deep(v: unknown, fn: (s: string) => string): unknown {
  if (typeof v === "string") return fn(v);
  if (Array.isArray(v)) return v.map((x) => deep(x, fn));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x, fn)]));
  return v;
}

export const defangDeep = <T>(v: T): T => deep(v, defang) as T;
export const refangDeep = <T>(v: T): T => deep(v, refang) as T;
export type { Json };
