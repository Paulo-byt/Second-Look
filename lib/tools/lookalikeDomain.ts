import { notCheckedYet, type ToolMeta, type ToolResult } from "./types";

/**
 * Compares a domain with the brand's confirmed official domain (typosquats, extra words, swapped TLDs).
 * Stub: returns an honest "unknown" until it is built.
 */
export const meta: ToolMeta = {
  id: "lookalike-domain",
  name: "Look-alike domain",
  kind: "fact",
  source: "Compared with the official domain",
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function run(input: { domain: string; officialDomain: string }): Promise<ToolResult> {
  return notCheckedYet(meta);
}
