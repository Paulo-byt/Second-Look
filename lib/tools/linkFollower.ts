import { notCheckedYet, type ToolMeta, type ToolResult } from "./types";

/**
 * Follows a link's redirects by hand (max 5 hops, 4 s timeout), reading headers only.
 * Never loads, renders or executes the page body (CLAUDE.md rule a).
 * Stub: returns an honest "unknown" until it is built.
 */
export const meta: ToolMeta = {
  id: "link-follower",
  name: "Link destination",
  kind: "fact",
  source: "Manual redirects, headers only",
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function run(input: { url: string }): Promise<ToolResult> {
  return notCheckedYet(meta);
}
