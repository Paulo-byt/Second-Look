import snapshot from "@/data/demo/snapshot.json";
import links from "@/data/demo/links.json";

/**
 * The home page's stats strip, computed ONLY from the dated demo snapshot (npm run snapshot:demo):
 * real reported phishing links from public feeds and official controls, checked by the tools.
 * "Flagged" = at least one red verified fact. Counts only; no link is shown.
 */
export interface SnapshotStats {
  /** ISO date the snapshot was taken. */
  takenAt: string;
  phishing: number;
  flagged: number;
  onGoogleList: number;
  official: number;
  officialMatched: number;
  feeds: string[];
}

type Row = { name: string; kind: string; status: string };

export function snapshotStats(): SnapshotStats | null {
  const entries = snapshot.entries as Record<string, { rows: Row[] }>;
  if (!snapshot.takenAt) return null;
  const rowsOf = (id: string) => entries[id]?.rows ?? [];
  const phishing = links.links.filter((l) => l.kind === "phishing" && rowsOf(l.id).length);
  const official = links.links.filter((l) => l.kind === "official" && rowsOf(l.id).length);
  return {
    takenAt: snapshot.takenAt,
    phishing: phishing.length,
    flagged: phishing.filter((l) => rowsOf(l.id).some((r) => r.kind === "fact" && r.status === "red")).length,
    onGoogleList: phishing.filter((l) => rowsOf(l.id).some((r) => r.name === "Google Safe Browsing" && r.status === "red")).length,
    official: official.length,
    officialMatched: official.filter((l) => rowsOf(l.id).some((r) => r.name === "Official website" && r.status === "green")).length,
    feeds: [...new Set(phishing.map((l) => l.feed))].sort(),
  };
}
