import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Per-day Gemini request counter. Counts only: never message content (CLAUDE.md rule d).
 * The day follows Pacific time, when the Gemini free-tier daily quota resets.
 *
 * Locally the count is also kept in .cache/gemini-usage.json (gitignored) so the dev
 * server and scripts share one total. On Vercel the filesystem is read-only, so the
 * count lives in memory per instance and appears in the function logs.
 */
type Counts = Record<string, Record<string, number>>; // day -> model -> requests

const FILE = join(process.cwd(), ".cache", "gemini-usage.json");
/** Unit tests count in memory only; live scripts (SECOND_LOOK_LIVE) share the file with the dev server. */
const quiet = () => !!process.env.VITEST && !process.env.SECOND_LOOK_LIVE;
const persist = !process.env.VERCEL && !quiet();
let counts: Counts | null = null;

export function pacificDay(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(now);
}

/** Re-reads the file each time when persisting, so the dev server and scripts don't overwrite each other's counts. */
function load(): Counts {
  if (persist) {
    try {
      counts = JSON.parse(readFileSync(FILE, "utf8")) as Counts;
    } catch {
      counts ??= {}; // first run
    }
  }
  counts ??= {};
  return counts;
}

/** Records one Gemini request and logs the running total for the day. */
export function recordGeminiRequest(model: string, now = new Date()): number {
  const c = load();
  const day = pacificDay(now);
  // Keep a week of history at most.
  for (const d of Object.keys(c).sort().slice(0, -7)) delete c[d];
  c[day] ??= {};
  c[day][model] = (c[day][model] ?? 0) + 1;
  const total = Object.values(c[day]).reduce((a, b) => a + b, 0);
  if (persist) {
    try {
      mkdirSync(join(process.cwd(), ".cache"), { recursive: true });
      writeFileSync(FILE, JSON.stringify(c, null, 2));
    } catch {
      /* counting must never break a check */
    }
  }
  if (!quiet()) console.info(`[gemini] ${day} PT: ${model} #${c[day][model]} (all models today: ${total})`);
  return total;
}

export function usageForDay(day = pacificDay()): Record<string, number> {
  return { ...(load()[day] ?? {}) };
}

/** Test helper. */
export function resetUsage() {
  counts = {};
}
