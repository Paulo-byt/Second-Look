import { fetchJson } from "@/lib/net/http";
import { displayUrl } from "@/lib/net/url";
import { SAFE_BROWSING_ADVISORY_URL, SAFE_BROWSING_SOURCE } from "./attribution";
import { row, timeLeft, type ToolDeps } from "./deps";
import type { ToolMeta, ToolResult } from "./types";

/**
 * Google Safe Browsing v4 Lookup API (threatMatches:find). A match is a red fact.
 * No match is NOT green: new scam sites often aren't listed yet, so it is a neutral line.
 * The key stays server-side (rule e) and never appears in errors or logs.
 * The UI shows Google's required attribution next to these rows.
 */
export const meta: ToolMeta = {
  id: "safe-browsing",
  name: "Google Safe Browsing",
  kind: "fact",
  source: SAFE_BROWSING_SOURCE,
};

export const ENDPOINT = "https://safebrowsing.googleapis.com/v4/threatMatches:find";
export const ADVISORY_URL = SAFE_BROWSING_ADVISORY_URL;

const THREAT_LABEL: Record<string, string> = {
  SOCIAL_ENGINEERING: "a phishing or deceptive site",
  MALWARE: "a malware site",
  UNWANTED_SOFTWARE: "a site that spreads unwanted software",
  POTENTIALLY_HARMFUL_APPLICATION: "a site with potentially harmful apps",
};

interface SbResponse {
  matches?: Array<{ threatType?: string; platformType?: string; threat?: { url?: string } }>;
}

export async function run(input: { urls: string[] }, deps: ToolDeps): Promise<ToolResult[]> {
  const urls = [...new Set(input.urls)].slice(0, 50);
  if (!urls.length) return [];
  if (!deps.safeBrowsingKey) {
    return [row(meta, { status: "unknown", finding: "Google Safe Browsing isn't set up on this server, so this list wasn't checked.", evidence: "", unavailable: true })];
  }
  let res: { status: number; json: SbResponse | null };
  try {
    res = await fetchJson<SbResponse>(deps.http, {
      url: `${ENDPOINT}?key=${encodeURIComponent(deps.safeBrowsingKey)}`,
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        client: { clientId: "second-look", clientVersion: "0.2" },
        threatInfo: {
          threatTypes: Object.keys(THREAT_LABEL),
          platformTypes: ["ANY_PLATFORM"],
          threatEntryTypes: ["URL"],
          threatEntries: urls.map((url) => ({ url })),
        },
      }),
      timeoutMs: timeLeft(deps, 2500),
      maxRedirects: 0,
    });
  } catch {
    return [row(meta, { status: "unknown", finding: "Couldn't check Google Safe Browsing right now.", evidence: "", unavailable: true })];
  }
  if (res.status !== 200) {
    return [row(meta, { status: "unknown", finding: "Couldn't check Google Safe Browsing right now.", evidence: `HTTP ${res.status}`, unavailable: true })];
  }

  const matches = res.json?.matches ?? [];
  if (!matches.length) {
    return [
      row(meta, {
        status: "unknown",
        finding: "Not on Google's known-threat list (new scam sites often aren't yet).",
        evidence: urls.map(displayUrl).join(" · "),
      }),
    ];
  }
  // One row per listed URL, naming every threat type Google gives for it.
  const byUrl = new Map<string, Set<string>>();
  for (const m of matches) {
    const url = m.threat?.url ?? "";
    if (!byUrl.has(url)) byUrl.set(url, new Set());
    if (m.threatType) byUrl.get(url)!.add(m.threatType);
  }
  return [...byUrl].map(([url, types]) => {
    const labels = [...types].map((t) => THREAT_LABEL[t] ?? t.toLowerCase().replace(/_/g, " "));
    return row(meta, {
      status: "red",
      finding: `Google Safe Browsing lists this link as ${labels.join(" and ")}.`,
      evidence: `${displayUrl(url)} · ${[...types].join(", ")}`,
    });
  });
}
