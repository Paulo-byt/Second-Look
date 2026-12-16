/**
 * npm run cache:examples: runs the built-in examples ONLY (chips + scam guide, our own text) through the full
 * live check and stores the results (data/examples-cache.json, defanged), so chips replay a
 * real, dated result. npm run eval:agent refreshes the same file, so you rarely need both.
 * Re-run after changing a prompt or schema (PROMPT_VERSION / AGENT_PROMPT_VERSION).
 * About 3–4 Gemini requests per chip. User messages are never cached.
 */
import { expect, test } from "vitest";
import { defaultCheckDeps, runCheck } from "@/lib/agent";
import { EXAMPLES } from "@/lib/check/examples";
import type { CheckResponse } from "@/lib/check/types";
import { snapshotFor } from "@/lib/demo/snapshot";
import { usageForDay } from "@/lib/usage";
import { storable, writeExampleCache } from "./example-cache-file";

test("cache example results", async () => {
  if (!process.env.GEMINI_API_KEY) throw new Error("Set GEMINI_API_KEY in .env.local.");
  const results = new Map<string, CheckResponse>();
  for (const ex of EXAMPLES) {
    // Offline tooling, so it can wait out Gemini's "high demand" moments.
    let r = (await runCheck({ text: ex.text }, defaultCheckDeps(snapshotFor))).result;
    for (let attempt = 2; !storable(r) && attempt <= 3; attempt++) {
      console.log(`${ex.id}: AI busy, retrying in 20s (attempt ${attempt}/3)`);
      await new Promise((res) => setTimeout(res, 20_000));
      r = (await runCheck({ text: ex.text }, defaultCheckDeps(snapshotFor))).result;
    }
    results.set(ex.id, r);
    console.log(`${ex.id.padEnd(20)} ${r.verdict.padEnd(16)} ${r.stats.geminiCalls} calls  ${(r.stats.ms / 1000).toFixed(1)}s`);
    await new Promise((res) => setTimeout(res, 6000));
  }
  const missing = writeExampleCache(results);
  expect(missing, "AI busy for these chips; try again later").toEqual([]);
  console.log(`Wrote ${EXAMPLES.length} entries. Gemini requests today: ${JSON.stringify(usageForDay())}`);
});
