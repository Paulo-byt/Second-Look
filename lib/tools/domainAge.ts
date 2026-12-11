import { notCheckedYet, type ToolMeta, type ToolResult } from "./types";

/**
 * Looks up a domain's registration date via RDAP (IANA bootstrap).
 * Stub: returns an honest "unknown" until it is built.
 */
export const meta: ToolMeta = {
  id: "domain-age",
  name: "Domain registration",
  kind: "fact",
  source: "RDAP registry lookup",
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function run(input: { domain: string }): Promise<ToolResult> {
  return notCheckedYet(meta);
}
