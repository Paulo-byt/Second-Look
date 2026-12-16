import sites from "@/data/official-sites.json";
import { domainInfo, isSameOrSubdomain } from "@/lib/net/domain";

/**
 * Official websites. The ONLY sources are data/official-sites.json (curated from Wikidata P856)
 * and a runtime Wikidata P856 lookup (lib/official/wikidata.ts). Never web search, never memory
 * (CLAUDE.md rule b).
 */
export interface OfficialEntry {
  name: string;
  aliases: string[];
  country?: string;
  /** Registrable domains; the first is the main site. */
  domains: string[];
  /** Brand words used by the look-alike check, e.g. "dhl", "gtbank". */
  tokens: string[];
  wikidata: string[];
  source: string;
  checkedOn: string;
}

export const OFFICIAL_SITES: readonly OfficialEntry[] = sites as OfficialEntry[];

/** Lower-case, letters and digits only, single spaces. "GTBank Plc." -> "gtbank plc". */
export function normalizeName(name: string): string {
  return name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/**
 * Is this sender name a brand we can look up? A short code ("20232"), a phone number
 * ("+234 803 000 0001") or a name that is mostly digits is not: looking those up on Wikidata
 * only finds unrelated things. Needs at least two letters, and more letters than digits.
 */
export function isBrandName(name: string | null | undefined): name is string {
  if (!name) return false;
  const letters = (name.match(/\p{L}/gu) ?? []).length;
  const digits = (name.match(/\p{N}/gu) ?? []).length;
  return letters >= 2 && letters > digits;
}

const CORPORATE = /\b(plc|ltd|limited|inc|llc|nigeria|ng|group|official|support|customer care|team|alert|alerts|services?)\b/g;

/** Finds the curated entry for a claimed sender name, or null. Whole-word matching only. */
export function findOfficialByName(name: string | null | undefined, list: readonly OfficialEntry[] = OFFICIAL_SITES): OfficialEntry | null {
  if (!name) return null;
  const n = normalizeName(name);
  if (!n) return null;
  const bare = n.replace(CORPORATE, " ").replace(/\s+/g, " ").trim();
  let best: { entry: OfficialEntry; score: number } | null = null;
  for (const entry of list) {
    for (const alias of [entry.name, ...entry.aliases]) {
      const a = normalizeName(alias);
      if (!a) continue;
      const exact = a === n || a === bare;
      // "DHL Express Nigeria" contains "dhl"; "UBA" must be a whole word, never inside "Cuba".
      const within = new RegExp(`(^| )${a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}( |$)`).test(n);
      const score = a.length + (exact ? 1000 : 0);
      if ((exact || within) && (!best || score > best.score)) best = { entry, score };
    }
  }
  return best?.entry ?? null;
}

/** The brand whose official domain this host is on, if any. */
export function officialOwnerOf(host: string, list: readonly OfficialEntry[] = OFFICIAL_SITES): OfficialEntry | null {
  const info = domainInfo(host);
  if (info.isIp || info.sharedHost) return null;
  return list.find((e) => e.domains.some((d) => isSameOrSubdomain(info.host, d))) ?? null;
}

export function isOfficialFor(host: string, domains: readonly string[]): boolean {
  const info = domainInfo(host);
  if (info.isIp || info.sharedHost) return false;
  return domains.some((d) => isSameOrSubdomain(info.host, d));
}

export function sourceLabel(entry: Pick<OfficialEntry, "wikidata" | "checkedOn">): string {
  return `Curated list from Wikidata ${entry.wikidata[0]} (official website, P856), checked ${entry.checkedOn}`;
}
