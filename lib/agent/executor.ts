import type { CheckTool } from "@/lib/check/types";
import type { Claims } from "@/lib/extract/types";
import { domainInfo } from "@/lib/net/domain";
import { NetError } from "@/lib/net/http";
import { findOfficialByName } from "@/lib/official/registry";
import { fetchableUrl } from "@/lib/tools/checks";
import type { ToolDeps } from "@/lib/tools/deps";
import * as domainAge from "@/lib/tools/domainAge";
import * as linkFollower from "@/lib/tools/linkFollower";
import * as lookalikeDomain from "@/lib/tools/lookalikeDomain";
import * as officialSite from "@/lib/tools/officialSite";
import * as phoneNumber from "@/lib/tools/phoneNumber";
import * as safeBrowsing from "@/lib/tools/safeBrowsing";
import type { ToolResult } from "@/lib/tools/types";
import * as ussdCode from "@/lib/tools/ussdCode";
import * as warningPatterns from "@/lib/tools/warningPatterns";
import type { CheckSpec } from "./tools";

/**
 * Runs one check (one tool on one target) with the Phase 2 tools and all their safety rules
 * (lib/net/http.ts: public IPs only, manual redirects, headers only, hard timeouts).
 * Work is shared inside one request: each link is followed once, each brand looked up once.
 * A tool that throws gives no rows (the trace marks it), never a crash and never red.
 */
export interface Executor {
  /** `deps` carries the round's deadline. */
  run(spec: CheckSpec, deps: ToolDeps): Promise<ToolResult[]>;
  /** Links followed so far, with where they ended. */
  follows(): Map<string, linkFollower.FollowResult>;
}

export interface ExecutorOptions {
  /** Stored rows (demo snapshot) for a link the follower couldn't reach. */
  snapshotFor?: (url: string) => ToolResult[] | null;
}

export function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname || null;
  } catch {
    return null;
  }
}

/** Same site: compares registrable domains ("www.dhl.com" = "dhl.com"). */
export const siteKey = (host: string) => {
  const d = domainInfo(host);
  return (d.registrable ?? d.host).toLowerCase();
};

/** Which stored rows belong to which tool. */
const STORED_ROWS: Partial<Record<CheckTool, (r: ToolResult) => boolean>> = {
  follow_link: (r) => r.name === "Link destination" || r.name === "Link shortener",
  safe_browsing: (r) => r.name === "Google Safe Browsing",
  domain_age: (r) => r.name === "Domain registration",
  lookalike_domain: (r) => r.name === "Look-alike domain",
};

export function createExecutor(claims: Claims, opts: ExecutorOptions = {}): Executor {
  const following = new Map<string, Promise<linkFollower.FollowResult>>();
  const followed = new Map<string, linkFollower.FollowResult>();
  const officials = new Map<string, Promise<officialSite.Official | null | "error">>();
  const sender = claims.claimedSender;
  const claimedBrand = findOfficialByName(sender.name)?.name ?? null;
  const requestsMoney = claims.requestedActions.some((a) => a === "pay" || a === "send_money");
  const claimUrls = claims.links.map((l) => fetchableUrl(l.url));

  // Demo links with stored results, by URL and by site (domain_age targets a host).
  const stored = new Map<string, ToolResult[]>();
  const storedSite = new Map<string, string>();
  for (const url of claimUrls) {
    const rows = opts.snapshotFor?.(url);
    const host = hostOf(url);
    if (!rows?.length || !host) continue;
    stored.set(url, rows);
    storedSite.set(siteKey(host), url);
  }

  const follow = (url: string, deps: ToolDeps) => {
    if (!following.has(url)) {
      following.set(
        url,
        linkFollower
          .run({ url }, deps)
          .catch((): linkFollower.FollowResult => {
            const outcome = { kind: "error" as const, error: new NetError("network", "failed") };
            return { rows: linkFollower.describe(url, { hops: [], finalUrl: url, outcome }), hops: [], finalUrl: url, outcome };
          })
          .then((f) => {
            followed.set(url, f);
            return f;
          }),
      );
    }
    return following.get(url)!;
  };

  /**
   * A demo link that can't be reached live: its stored, dated rows stand in for the live ones
   * (the phishing site was taken down after it was checked). null = use the live result.
   */
  async function storedRows(tool: CheckTool, url: string | undefined, deps: ToolDeps): Promise<ToolResult[] | null> {
    const pick = STORED_ROWS[tool];
    if (!url || !pick || !stored.has(url)) return null;
    const f = await follow(url, deps);
    const unreachable = f.outcome.kind === "error" && f.outcome.error.kind !== "blocked";
    return unreachable ? stored.get(url)!.filter(pick) : null;
  }

  const official = (brand: string, deps: ToolDeps) => {
    const key = brand.toLowerCase();
    if (!officials.has(key)) {
      const type = brand === sender.name ? sender.type : "other";
      officials.set(key, officialSite.resolveOfficial({ name: brand, type }, deps).catch(() => "error" as const));
    }
    return officials.get(key)!;
  };

  async function run(spec: CheckSpec, deps: ToolDeps): Promise<ToolResult[]> {
    switch (spec.tool) {
      case "follow_link": {
        const f = await follow(spec.target, deps);
        return (await storedRows("follow_link", spec.target, deps)) ?? f.rows;
      }
      case "domain_age": {
        const fromStore = await storedRows("domain_age", storedSite.get(siteKey(spec.target)), deps);
        return fromStore ?? domainAge.run({ host: spec.target }, deps);
      }
      case "safe_browsing": {
        const fromStore = await storedRows("safe_browsing", spec.target, deps);
        return fromStore ?? safeBrowsing.run({ urls: [...new Set([spec.target, ...(spec.urls ?? [])])] }, deps);
      }
      case "lookalike_domain": {
        const host = hostOf(spec.target);
        if (!host) return [];
        const fromStore = await storedRows("lookalike_domain", spec.target, deps);
        return fromStore ?? lookalikeDomain.run({ url: spec.target, host, claimedBrand });
      }
      case "official_site": {
        const resolved = await official(spec.target, deps);
        // Compare with every link (and where it ended, if it was followed) and every email domain.
        const links = await Promise.all(
          claimUrls.map(async (url) => {
            const f = following.has(url) ? await following.get(url)! : null;
            const host = hostOf(url);
            return host ? [{ url, host, finalHost: f ? hostOf(f.finalUrl) : null }] : [];
          }),
        );
        const brandSender = { name: spec.target, type: spec.target === sender.name ? sender.type : ("other" as const) };
        const emailDomains = [...new Set(claims.emails.map((e) => e.domain))];
        return officialSite.describe(resolved, { sender: brandSender, links: links.flat(), emailDomains });
      }
      case "phone_check": {
        const p = claims.phoneNumbers.find((x) => (x.e164 ?? x.raw) === spec.target) ?? { raw: spec.target, e164: null, country: null };
        return phoneNumber.run({ phone: p, region: p.country ?? sender.countryHint, sender });
      }
      case "ussd_check":
        return ussdCode.run({ code: spec.target, requestsMoney });
      case "warning_patterns":
        return warningPatterns.run({ patterns: claims.patterns });
    }
  }

  return {
    run: (spec, deps) => run(spec, deps).catch(() => [] as ToolResult[]),
    follows: () => followed,
  };
}
