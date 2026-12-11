import { notCheckedYet, type ToolMeta, type ToolResult } from "./types";

/**
 * Finds a brand's official website from data/official-sites.json, then Wikidata P856.
 * Never from web search results. Unconfirmed = say so (CLAUDE.md rule b).
 * Stub: returns an honest "unknown" until it is built.
 */
export const meta: ToolMeta = {
  id: "official-site",
  name: "Official website",
  kind: "fact",
  source: "Curated list + Wikidata (P856)",
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function run(input: { brand: string; domain?: string }): Promise<ToolResult> {
  return notCheckedYet(meta);
}
