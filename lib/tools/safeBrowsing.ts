import { notCheckedYet, type ToolMeta, type ToolResult } from "./types";

/**
 * Checks URLs against Google Safe Browsing. Key read server-side only (rule e).
 * Stub: returns an honest "unknown" until it is built.
 */
export const meta: ToolMeta = {
  id: "safe-browsing",
  name: "Google Safe Browsing",
  kind: "fact",
  source: "Google Safe Browsing API v4",
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function run(input: { urls: string[] }): Promise<ToolResult> {
  return notCheckedYet(meta);
}
