/**
 * Writes data/examples-cache.json: full stored results for the built-in example chips ONLY
 * (our own text). Defanged, because the examples contain real reported phishing links.
 * Used by npm run cache:examples and npm run eval:agent (so one live run fills both).
 */
import { writeFileSync } from "node:fs";
import type { CheckResponse } from "@/lib/check/types";
import { CACHE_VERSION } from "@/lib/check/example-cache";
import { EXAMPLES } from "@/lib/check/examples";
import { defangDeep } from "@/lib/demo/defang";

/** A result worth storing for a chip: the full agent path ran, nothing was busy. */
export const storable = (r: CheckResponse) => r.aiStatus === "ok" && r.mode === "agent" && r.explanation.source === "ai";

/** A result that already has a `checkedAt` (kept from the stored file) keeps its date. */
export function writeExampleCache(results: Map<string, CheckResponse & { checkedAt?: string }>): string[] {
  const checkedAt = new Date().toISOString();
  const entries: Record<string, CheckResponse & { checkedAt: string }> = {};
  for (const ex of EXAMPLES) {
    const r = results.get(ex.id);
    if (r && storable(r)) entries[ex.id] = { checkedAt, ...r };
  }
  const missing = EXAMPLES.filter((e) => !entries[e.id]).map((e) => e.id);
  if (missing.length) return missing;
  writeFileSync("data/examples-cache.json", JSON.stringify({ version: CACHE_VERSION, defanged: true, entries: defangDeep(entries) }, null, 2) + "\n");
  return [];
}
