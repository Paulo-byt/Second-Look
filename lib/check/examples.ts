import testMessages from "@/data/test-messages.json";
import { fillDemoLinks } from "@/lib/demo/links";

/**
 * Test messages with their demo links filled in (in memory only: the JSON keeps
 * {{demo:<id>}} placeholders and the links file is defanged).
 */
export const TEST_MESSAGES = testMessages.messages.map((m) => ({ ...m, text: fillDemoLinks(m.text) }));

/** Built-in example messages shown as chips. */
export const EXAMPLES: ReadonlyArray<{ id: string; label: string; text: string }> = TEST_MESSAGES.filter((m) => m.chip).map(
  ({ id, label, text }) => ({ id, label, text }),
);
