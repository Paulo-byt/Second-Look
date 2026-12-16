import cache from "@/data/examples-cache.json";
import { AGENT_PROMPT_VERSION } from "@/lib/agent/prompt";
import { defang, refangDeep } from "@/lib/demo/defang";
import { DEMO_LINKS, REPORTED_LINKS } from "@/lib/demo/links";
import { normalizeMessage } from "@/lib/extract/normalize";
import { PROMPT_VERSION } from "@/lib/extract/prompt";
import { EXAMPLES } from "./examples";
import type { CheckResponse } from "./types";

/**
 * Stored FULL results for the built-in example chips ONLY (npm run cache:examples, or written
 * by npm run eval:agent). They're our own text, so replaying them saves free-tier quota and
 * keeps the demo steady after a phishing site is taken down; the UI says "Checked on <date>".
 * A user's message is never cached, stored or logged: this lookup only matches the examples.
 * The file is stored defanged (it contains real phishing links) and refanged in memory.
 */
export const CACHE_VERSION = `${PROMPT_VERSION}+${AGENT_PROMPT_VERSION}`;

export type CachedResult = CheckResponse & { checkedAt: string };
type CacheFile = { version: string | null; entries: Record<string, CachedResult> };

const file = cache as unknown as CacheFile;
const valid = file.version === CACHE_VERSION;
const entries: Record<string, CachedResult> = valid ? refangDeep(file.entries) : {};
const byText = new Map(EXAMPLES.map((e) => [normalizeMessage(e.text), e.id]));

export function cachedExample(text: string): CachedResult | null {
  if (!valid) return null;
  const id = byText.get(normalizeMessage(text));
  return (id && entries[id]) || null;
}

export function exampleIdFor(text: string): string | null {
  return byText.get(normalizeMessage(text)) ?? null;
}

/**
 * The home page's sample data: the DHL parcel-fee example, a real reported phishing link
 * (Safe Browsing listed, not DHL's official site). Shown defanged on the page (storedExampleDefanged).
 */
export const SAMPLE_EXAMPLE_ID = "courier-fee";

/** A stored example by id (refanged in memory), e.g. as the home page's sample data. */
export function storedExample(id: string): CachedResult | null {
  return (valid && entries[id]) || null;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * A stored example for static showcase panels: every reported phishing host in it (the message's
 * own links and every non-official demo link) is defanged (hxxps://evil[.]com), so none appears
 * clickable or copy-ready on a page. Official sites (dhl.com) stay readable.
 */
export function storedExampleDefanged(id: string): CachedResult | null {
  const entry = storedExample(id);
  if (!entry) return null;
  const hosts = new Set<string>(entry.claims.links.map((l) => l.host));
  for (const l of [...DEMO_LINKS, ...REPORTED_LINKS]) if (l.kind !== "official") hosts.add(new URL(l.url).hostname);
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}.-])(?:https?://)?(?:${[...hosts].sort((x, y) => y.length - x.length).map(escapeRe).join("|")})(?![\\p{L}\\p{N}-])`,
    "gu",
  );
  return deepStrings(entry, (s) => s.replace(pattern, (m) => defang(m)));
}

function deepStrings<T>(v: T, fn: (s: string) => string): T {
  if (typeof v === "string") return fn(v) as T;
  if (Array.isArray(v)) return v.map((x) => deepStrings(x, fn)) as T;
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deepStrings(x, fn)])) as T;
  return v;
}
