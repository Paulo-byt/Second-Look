import { notCheckedYet, type ToolMeta, type ToolResult } from "./types";

/**
 * Checks a phone number's country, type and format, and compares it with official contacts when known.
 * Stub: returns an honest "unknown" until it is built.
 */
export const meta: ToolMeta = {
  id: "phone-number",
  name: "Phone number",
  kind: "fact",
  source: "Numbering-plan check",
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function run(input: { number: string; brand?: string }): Promise<ToolResult> {
  return notCheckedYet(meta);
}
