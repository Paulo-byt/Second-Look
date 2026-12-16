/**
 * npm run cache:examples: precomputes the READING (extraction) of the built-in example
 * chips ONLY (our own text) and writes data/examples-cache.json, defanged because the
 * examples contain real reported phishing links. The checks always run live.
 * Re-run after changing the prompt or schema (PROMPT_VERSION). User messages are never cached.
 */
import { writeFileSync } from "node:fs";
import { expect, test } from "vitest";
import { EXAMPLES } from "@/lib/check/examples";
import { defangDeep } from "@/lib/demo/defang";
import { extractMessage } from "@/lib/extract";
import { PROMPT_VERSION } from "@/lib/extract/prompt";
import type { Extraction } from "@/lib/extract/types";
import { usageForDay } from "@/lib/usage";

test("cache example readings", async () => {
  if (!process.env.GEMINI_API_KEY) throw new Error("Set GEMINI_API_KEY in .env.local.");
  const entries: Record<string, Omit<Extraction, "aiFailures" | "droppedQuotes">> = {};
  for (const ex of EXAMPLES) {
    // Offline tooling, so it can wait out Gemini's "high demand" 503s.
    let x = await extractMessage({ text: ex.text });
    for (let attempt = 2; x.aiStatus !== "ok" && attempt <= 3; attempt++) {
      console.log(`${ex.id}: AI busy, retrying in 20s (attempt ${attempt}/3)`);
      await new Promise((r) => setTimeout(r, 20_000));
      x = await extractMessage({ text: ex.text });
    }
    expect(x.aiStatus, `${ex.id}: AI busy, try again later`).toBe("ok");
    const { aiFailures: _f, droppedQuotes: _d, ...keep } = x;
    void _f;
    void _d;
    entries[ex.id] = keep;
    console.log(`${ex.id.padEnd(20)} ${x.model}  ${x.highlights.length} highlights`);
    await new Promise((r) => setTimeout(r, 4500));
  }
  writeFileSync("data/examples-cache.json", JSON.stringify({ promptVersion: PROMPT_VERSION, defanged: true, entries: defangDeep(entries) }, null, 2) + "\n");
  console.log(`Wrote ${EXAMPLES.length} entries (prompt ${PROMPT_VERSION}). Gemini requests today: ${JSON.stringify(usageForDay())}`);
});
