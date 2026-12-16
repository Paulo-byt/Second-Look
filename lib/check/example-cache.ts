import cache from "@/data/examples-cache.json";
import { refangDeep } from "@/lib/demo/defang";
import type { Extraction } from "@/lib/extract/types";
import { normalizeMessage } from "@/lib/extract/normalize";
import { PROMPT_VERSION } from "@/lib/extract/prompt";
import { EXAMPLES } from "./examples";

/**
 * Precomputed READINGS (extraction only) for the built-in example chips ONLY
 * (npm run cache:examples). They're our own text, so caching them saves free-tier quota.
 * The checks still run live on every request. A user's message is never cached, stored or
 * logged: this lookup only ever matches the example texts.
 * The file is stored defanged (it contains real phishing links) and refanged in memory.
 */
type CacheFile = { promptVersion: string | null; entries: Record<string, Omit<Extraction, "aiFailures" | "droppedQuotes">> };

const file = cache as unknown as CacheFile;
const valid = file.promptVersion === PROMPT_VERSION;
const entries = valid ? refangDeep(file.entries) : {};
const byText = new Map(EXAMPLES.map((e) => [normalizeMessage(e.text), e.id]));

export function cachedExample(text: string): Extraction | null {
  if (!valid) return null;
  const id = byText.get(normalizeMessage(text));
  const hit = id ? entries[id] : undefined;
  return hit ? { ...hit, droppedQuotes: 0, aiFailures: [] } : null;
}
