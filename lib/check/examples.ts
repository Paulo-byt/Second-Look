import testMessages from "@/data/test-messages.json";
import { fillDemoLinks } from "@/lib/demo/links";

/**
 * Test messages with their demo links filled in (in memory only: the JSON keeps
 * {{demo:<id>}} placeholders and the links file is defanged).
 */
export const TEST_MESSAGES = testMessages.messages.map((m) => ({ ...m, text: fillDemoLinks(m.text) }));

export interface Example {
  id: string;
  label: string;
  text: string;
  /** Shown as a chip under the checker. */
  chip: boolean;
}

/**
 * Built-in examples: the chips under the checker plus the scam guide's "Try this example"
 * messages (/scams, /?example=<id>). Each has a stored result, so it replays without using the
 * free AI quota and doesn't count towards the per-person limit.
 */
export const EXAMPLES: ReadonlyArray<Example> = TEST_MESSAGES.filter((m) => m.chip || m.guide).map(({ id, label, text, chip }) => ({
  id,
  label,
  text,
  chip,
}));

/** The chips shown under the checker. */
export const CHIP_EXAMPLES = EXAMPLES.filter((e) => e.chip);

/** `?example=<id>` -> the built-in example to load, or null for anything else. */
export function exampleFromSearch(search: string): Example | null {
  const id = new URLSearchParams(search).get("example");
  return (id && EXAMPLES.find((e) => e.id === id)) || null;
}
