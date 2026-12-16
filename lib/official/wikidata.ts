import { asciiHost, domainInfo } from "@/lib/net/domain";
import { fetchJson, type HttpFn } from "@/lib/net/http";
import { normalizeName } from "./registry";

/**
 * Runtime Wikidata lookup of a brand's official website (P856), for senders not in the
 * curated list. Only an item whose label or alias matches the name exactly is used, and only
 * its non-deprecated P856 values. Results are cached in memory: brand names and official
 * sites are public data, never user data.
 */
export interface WikidataOfficial {
  qid: string;
  label: string;
  domains: string[];
}

const API = "https://www.wikidata.org/w/api.php";
const TTL_MS = 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 500;
const cache = new Map<string, { at: number; value: WikidataOfficial | null }>();

interface SearchResult {
  search?: Array<{ id: string; label?: string; match?: { type?: string; text?: string } }>;
}
interface EntitiesResult {
  entities?: Record<string, { labels?: { en?: { value?: string } }; claims?: { P856?: Array<{ rank?: string; mainsnak?: { datavalue?: { value?: unknown } } }> } }>;
}

export async function wikidataOfficialSite(name: string, http: HttpFn, timeoutMs: number): Promise<WikidataOfficial | null> {
  const key = normalizeName(name);
  if (!key || key.length < 2) return null;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;

  const deadline = Date.now() + timeoutMs;
  const search = await fetchJson<SearchResult>(http, {
    url: `${API}?${new URLSearchParams({ action: "wbsearchentities", search: name, language: "en", type: "item", limit: "7", format: "json" })}`,
    method: "GET",
    headers: { accept: "application/json" },
    timeoutMs: Math.max(1, deadline - Date.now()),
  });
  const exact = (search.json?.search ?? []).filter(
    (s) => normalizeName(s.match?.text ?? "") === key || normalizeName(s.label ?? "") === key,
  );
  let value: WikidataOfficial | null = null;
  if (exact.length) {
    const ids = exact.map((s) => s.id).filter((id) => /^Q\d+$/.test(id));
    const ents = await fetchJson<EntitiesResult>(http, {
      url: `${API}?${new URLSearchParams({ action: "wbgetentities", ids: ids.join("|"), props: "claims|labels", languages: "en", format: "json" })}`,
      method: "GET",
      headers: { accept: "application/json" },
      timeoutMs: Math.max(1, deadline - Date.now()),
    });
    // Search order is Wikidata's relevance ranking: take the first exact match that has a website.
    for (const id of ids) {
      const ent = ents.json?.entities?.[id];
      const domains = [
        ...new Set(
          (ent?.claims?.P856 ?? [])
            .filter((c) => c.rank !== "deprecated")
            .map((c) => c.mainsnak?.datavalue?.value)
            .filter((v): v is string => typeof v === "string")
            .map((v) => {
              try {
                return domainInfo(asciiHost(new URL(v).hostname)).registrable;
              } catch {
                return null;
              }
            })
            .filter((d): d is string => !!d),
        ),
      ];
      if (domains.length) {
        value = { qid: id, label: ent?.labels?.en?.value ?? name, domains };
        break;
      }
    }
  }
  if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value as string);
  cache.set(key, { at: Date.now(), value });
  return value;
}

/** Test helper. */
export function clearWikidataCache() {
  cache.clear();
}
