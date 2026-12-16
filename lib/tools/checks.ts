import type { Claims } from "@/lib/extract/types";
import { domainInfo } from "@/lib/net/domain";
import { NetError } from "@/lib/net/http";
import { findOfficialByName, isBrandName } from "@/lib/official/registry";
import { defaultToolDeps, type ToolDeps } from "./deps";
import * as domainAge from "./domainAge";
import * as linkFollower from "./linkFollower";
import * as lookalikeDomain from "./lookalikeDomain";
import * as officialSite from "./officialSite";
import * as phoneNumber from "./phoneNumber";
import * as safeBrowsing from "./safeBrowsing";
import type { ToolResult } from "./types";
import * as ussdCode from "./ussdCode";
import * as warningPatterns from "./warningPatterns";

/**
 * Phase 2: runs the relevant tools deterministically on what extraction found. No agent and
 * no verdict yet. Tools run in parallel inside one ~6 s budget; a tool that fails or runs out
 * of time returns an honest "unknown" row, never red, never a crash.
 */
export const MAX_LINKS = 4;
export const MAX_PHONES = 4;
export const MAX_CODES = 4;

/** Adds a scheme to a bare link ("dhl.com/track"), the way a phone opens it. */
export function fetchableUrl(url: string): string {
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(url) ? url : `http://${url}`;
}

const SEVERITY: Record<ToolResult["status"], number> = { red: 0, amber: 1, green: 2, unknown: 3 };

/** Strongest first; within a status, facts before patterns; otherwise tool order. */
export function sortEvidence(rows: ToolResult[]): ToolResult[] {
  return rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => SEVERITY[a.r.status] - SEVERITY[b.r.status] || (a.r.kind === b.r.kind ? 0 : a.r.kind === "fact" ? -1 : 1) || a.i - b.i)
    .map((x) => x.r);
}

function dedupe(rows: ToolResult[]): ToolResult[] {
  const seen = new Set<string>();
  return rows.filter((r) => {
    const key = `${r.name}|${r.kind}|${r.finding}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname || null;
  } catch {
    return null;
  }
}

const siteKey = (host: string) => {
  const d = domainInfo(host);
  return d.registrable ?? d.host;
};

export interface CheckOptions {
  deps?: ToolDeps;
  /**
   * Stored rows (demo snapshot) for a link the live follower couldn't reach, or null.
   * Lets the demo keep real, dated evidence after a phishing site is taken down.
   */
  snapshotFor?: (url: string) => ToolResult[] | null;
}

export async function runChecks(claims: Claims, opts: CheckOptions = {}): Promise<ToolResult[]> {
  const deps = opts.deps ?? defaultToolDeps();
  const links = claims.links
    .map((l) => fetchableUrl(l.url))
    .map((url) => ({ url, host: hostOf(url) }))
    .filter((l): l is { url: string; host: string } => !!l.host)
    .slice(0, MAX_LINKS);
  const sender = claims.claimedSender;
  const claimedBrand = findOfficialByName(sender.name)?.name ?? null;
  const requestsMoney = claims.requestedActions.some((a) => a === "pay" || a === "send_money");

  // Shared lookups, started at once: official site, and domain age per site (deduplicated).
  const officialP = isBrandName(sender.name) ? officialSite.resolveOfficial(sender, deps).catch(() => "error" as const) : Promise.resolve(null);
  const ages = new Map<string, Promise<ToolResult[]>>();
  const ageFor = (host: string) => {
    const key = siteKey(host);
    if (!ages.has(key)) ages.set(key, domainAge.run({ host }, deps).catch(() => []));
    return ages.get(key)!;
  };
  links.forEach((l) => void ageFor(l.host));

  const linkGroups = links.map(async (l): Promise<ToolResult[]> => {
    const follow = await linkFollower.run({ url: l.url }, deps).catch((): linkFollower.FollowResult => {
      const outcome = { kind: "error" as const, error: new NetError("network", "failed") };
      return { rows: linkFollower.describe(l.url, { hops: [], finalUrl: l.url, outcome }), hops: [], finalUrl: l.url, outcome };
    });
    const unreachable = follow.outcome.kind === "error" && follow.outcome.error.kind !== "blocked";
    if (unreachable) {
      const stored = opts.snapshotFor?.(l.url);
      if (stored?.length) return stored;
    }
    const finalHost = hostOf(follow.finalUrl);
    const moved = !!finalHost && siteKey(finalHost) !== siteKey(l.host);
    const urls = [...new Set([l.url, ...follow.hops.map((h) => h.url), follow.finalUrl])];
    const [startAge, endAge, sb, official] = await Promise.all([
      ageFor(l.host),
      moved ? ageFor(finalHost!) : Promise.resolve([] as ToolResult[]),
      safeBrowsing.run({ urls }, deps).catch(() => [] as ToolResult[]),
      officialP,
    ]);
    return [
      ...follow.rows,
      ...officialSite.describe(official, { sender, links: [{ url: l.url, host: l.host, finalHost }], emailDomains: [] }),
      ...lookalikeDomain.run({ url: l.url, host: l.host, claimedBrand }),
      ...(moved ? lookalikeDomain.run({ url: follow.finalUrl, host: finalHost!, claimedBrand }) : []),
      ...startAge,
      ...endAge,
      ...sb,
    ];
  });

  const rows: ToolResult[] = (await Promise.all(linkGroups)).flat();

  // Official site for emails, or as a pointer when there's nothing to compare.
  const emailDomains = [...new Set(claims.emails.map((e) => e.domain))];
  if (sender.name && (!links.length || emailDomains.length)) {
    rows.push(...officialSite.describe(await officialP, { sender, links: [], emailDomains }));
  }
  for (const p of claims.phoneNumbers.slice(0, MAX_PHONES)) {
    rows.push(...phoneNumber.run({ phone: p, region: p.country ?? sender.countryHint, sender }));
  }
  for (const c of (claims.ussdCodes ?? []).slice(0, MAX_CODES)) rows.push(...ussdCode.run({ code: c.code, requestsMoney }));
  rows.push(...warningPatterns.run({ patterns: claims.patterns }));

  return sortEvidence(dedupe(rows));
}
