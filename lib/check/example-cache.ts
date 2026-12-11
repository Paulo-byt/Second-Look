import cache from "@/data/examples-cache.json";
import { normalizeMessage } from "@/lib/extract/normalize";
import { PROMPT_VERSION } from "@/lib/extract/prompt";
import { EXAMPLES } from "./examples";
import type { CheckResponse } from "./types";

/**
 * Precomputed results for the built-in example chips ONLY (npm run cache:examples).
 * They're our own text, so caching them saves free-tier quota. A user's message is
 * never cached, stored or logged: this lookup only ever matches the example texts.
 */
const entries = (cache as { promptVersion: string | null; entries: Record<string, CheckResponse> }).entries;
const valid = (cache as { promptVersion: string | null }).promptVersion === PROMPT_VERSION;
const byText = new Map(EXAMPLES.map((e) => [normalizeMessage(e.text), e.id]));

export function cachedExample(text: string): CheckResponse | null {
  if (!valid) return null;
  const id = byText.get(normalizeMessage(text));
  return id ? (entries[id] ?? null) : null;
}
