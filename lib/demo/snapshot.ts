import snapshot from "@/data/demo/snapshot.json";
import { isToolResult, type ToolResult } from "@/lib/tools/types";
import { refangDeep } from "./defang";
import { DEMO_LINKS, linkKey } from "./links";

/**
 * Stored, dated results for the demo links (npm run snapshot:demo). Used only when a demo
 * link can't be reached live (e.g. the phishing site was taken down), so the demo still shows
 * real evidence. Every stored row carries checkedAt; the UI says "Checked on <date>".
 */
interface SnapshotFile {
  takenAt: string | null;
  entries: Record<string, { url: string; checkedAt: string; rows: ToolResult[] }>;
}

const file = refangDeep(snapshot as SnapshotFile);
const byKey = new Map<string, ToolResult[]>();
for (const link of DEMO_LINKS) {
  const entry = file.entries[link.id];
  if (!entry?.rows?.length) continue;
  const rows = entry.rows.map((r) => ({ ...r, checkedAt: r.checkedAt ?? entry.checkedAt })).filter(isToolResult);
  byKey.set(linkKey(link.url), rows);
}

export function snapshotFor(url: string): ToolResult[] | null {
  return byKey.get(linkKey(url)) ?? null;
}

export const SNAPSHOT_TAKEN_AT = file.takenAt;
