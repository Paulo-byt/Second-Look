import cache from "@/data/examples-cache.json";
import { AGENT_PROMPT_VERSION } from "@/lib/agent/prompt";
import { refangDeep } from "@/lib/demo/defang";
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

/** The home page's sample data: a stored example whose links are reserved .example domains only. */
export const SAMPLE_EXAMPLE_ID = "bvn-suspended";

/** A stored example by id (refanged in memory), e.g. as the home page's sample data. */
export function storedExample(id: string): CachedResult | null {
  return (valid && entries[id]) || null;
}
