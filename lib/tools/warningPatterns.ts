import { notCheckedYet, type ToolMeta, type ToolResult } from "./types";

/**
 * Labels known scam wording: urgency, payment requests, secrecy, credential asks.
 * Inferred from wording, so kind = "pattern" (WARNING PATTERN in the UI).
 * Stub: returns an honest "unknown" until it is built.
 */
export const meta: ToolMeta = {
  id: "warning-patterns",
  name: "Warning patterns",
  kind: "pattern",
  source: "Second Look warning patterns",
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function run(input: { text: string }): Promise<ToolResult> {
  return notCheckedYet(meta);
}
