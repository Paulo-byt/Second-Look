import testMessages from "@/data/test-messages.json";

/** Built-in example messages shown as chips. Our own made-up text (data/test-messages.json). */
export const EXAMPLES: ReadonlyArray<{ id: string; label: string; text: string }> = testMessages.messages
  .filter((m) => m.chip)
  .map(({ id, label, text }) => ({ id, label, text }));
