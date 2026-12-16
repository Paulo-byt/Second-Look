import { domainInfo } from "@/lib/net/domain";
import { assertFetchableUrl, classifyNetError, NetError, type HttpResponse } from "@/lib/net/http";
import { displayUrl } from "@/lib/net/url";
import { plural, row, timeLeft, type ToolDeps } from "./deps";
import type { ToolMeta, ToolResult } from "./types";

/**
 * Follows a link's redirects by hand: max 5 hops, 4 s in total, headers only.
 * HEAD first; if the server refuses HEAD, a GET that is dropped as soon as the headers arrive.
 * Never loads, renders or executes a page body (CLAUDE.md rule a). Every hop is checked
 * against private addresses (lib/net/http.ts).
 */
export const meta: ToolMeta = {
  id: "link-follower",
  name: "Link destination",
  kind: "fact",
  source: "Followed by hand, headers only",
};

export const MAX_HOPS = 5;
export const FOLLOW_BUDGET_MS = 4000;

/** Common public URL shorteners. Using one isn't proof of fraud: it only hides the destination. */
export const SHORTENERS = new Set([
  "bit.ly", "bitly.com", "tinyurl.com", "t.co", "goo.gl", "ow.ly", "is.gd", "buff.ly", "rebrand.ly", "cutt.ly",
  "shorturl.at", "rb.gy", "t.ly", "s.id", "tiny.cc", "lnkd.in", "shorte.st", "adf.ly", "bl.ink", "short.io",
  "qrco.de", "v.gd", "tr.im", "x.co", "u.to", "clck.ru", "shrtco.de", "t2m.io", "urlz.fr", "bit.do", "surl.li",
  "tinu.be", "gg.gg", "1url.com", "shorturl.asia", "da.gd", "kutt.it", "n9.cl", "trib.al", "dub.sh", "rebrand.ly",
]);

export interface Hop {
  url: string;
  status: number;
}

export type FollowOutcome =
  | { kind: "reached" } // a final non-redirect answer
  | { kind: "loop" }
  | { kind: "too_many" }
  | { kind: "error"; error: NetError };

export interface FollowResult {
  rows: ToolResult[];
  hops: Hop[];
  /** Where the link ended up (last URL tried). */
  finalUrl: string;
  outcome: FollowOutcome;
}

const REDIRECT = new Set([301, 302, 303, 307, 308]);
/** HEAD refusals worth a headers-only GET instead. */
const RETRY_WITH_GET = new Set([400, 403, 404, 405, 406, 429, 500, 501, 503]);

/** "Refresh: 0; url=https://..." is a header-level redirect, so it can be followed without the body. */
function refreshTarget(value: string | undefined): string | null {
  if (!value) return null;
  const m = /url\s*=\s*['"]?([^'"\s;]+)/i.exec(value);
  return m ? m[1] : null;
}

async function headersOf(url: string, deps: ToolDeps, deadline: number): Promise<HttpResponse> {
  const budget = () => Math.max(1, Math.min(deadline, deps.deadline) - Date.now());
  let head: HttpResponse | null = null;
  try {
    head = await deps.http({ url, method: "HEAD", timeoutMs: budget() });
    if (!RETRY_WITH_GET.has(head.status)) return head;
  } catch (err) {
    const e = classifyNetError(err);
    // DNS failures, blocked targets and bad URLs won't change with GET.
    if (e.kind === "dns" || e.kind === "blocked" || e.kind === "bad_url" || e.kind === "tls") throw e;
  }
  if (Math.min(deadline, deps.deadline) - Date.now() < 150) {
    if (head) return head;
    throw new NetError("timeout", "the server didn't answer in time");
  }
  try {
    // readBody false: the transport drops the connection right after the headers.
    return await deps.http({ url, method: "GET", timeoutMs: budget() });
  } catch (err) {
    if (head) return head;
    throw classifyNetError(err);
  }
}

export async function follow(url: string, deps: ToolDeps): Promise<{ hops: Hop[]; finalUrl: string; outcome: FollowOutcome }> {
  const deadline = Date.now() + timeLeft(deps, FOLLOW_BUDGET_MS);
  const hops: Hop[] = [];
  const seen = new Set<string>();
  let current = url;
  for (let i = 0; i <= MAX_HOPS; i++) {
    try {
      current = assertFetchableUrl(current).href;
    } catch (err) {
      return { hops, finalUrl: current, outcome: { kind: "error", error: classifyNetError(err) } };
    }
    if (seen.has(current)) return { hops, finalUrl: current, outcome: { kind: "loop" } };
    seen.add(current);
    if (Date.now() >= deadline) return { hops, finalUrl: current, outcome: { kind: "error", error: new NetError("timeout", "ran out of time") } };
    let res: HttpResponse;
    try {
      res = await headersOf(current, deps, deadline);
    } catch (err) {
      return { hops, finalUrl: current, outcome: { kind: "error", error: classifyNetError(err) } };
    }
    hops.push({ url: current, status: res.status });
    const target = REDIRECT.has(res.status) ? res.headers.location : refreshTarget(res.headers.refresh);
    if (!target) return { hops, finalUrl: current, outcome: { kind: "reached" } };
    let next: string;
    try {
      next = new URL(target, current).href;
    } catch {
      return { hops, finalUrl: current, outcome: { kind: "reached" } };
    }
    if (i === MAX_HOPS) return { hops, finalUrl: next, outcome: { kind: "too_many" } };
    current = next;
  }
  return { hops, finalUrl: current, outcome: { kind: "too_many" } };
}

const hostOf = (u: string) => {
  try {
    return domainInfo(new URL(u).hostname).unicodeHost;
  } catch {
    return u;
  }
};
const siteOf = (u: string) => {
  try {
    const d = domainInfo(new URL(u).hostname);
    return d.registrable ?? d.host;
  } catch {
    return u;
  }
};

function chainEvidence(hops: Hop[], finalUrl: string): string {
  const urls = hops.map((h) => `${displayUrl(h.url)} (${h.status})`);
  if (!hops.length || hops.at(-1)!.url !== finalUrl) urls.push(displayUrl(finalUrl));
  return urls.join(" → ");
}

const ERROR_FINDING: Record<NetError["kind"], (host: string) => { status: "amber" | "unknown"; finding: string; unavailable?: boolean }> = {
  dns: (h) => ({ status: "unknown", finding: `${h} doesn't resolve right now, so nothing loads there. The site may have been taken down.` }),
  blocked: (h) => ({ status: "amber", finding: `This link points to a private or local network address (${h}), not a public website. We didn't follow it.` }),
  bad_url: () => ({ status: "unknown", finding: "This isn't a web link we can follow." }),
  timeout: (h) => ({ status: "unknown", finding: `Couldn't reach ${h} right now, so we couldn't see where the link goes.`, unavailable: true }),
  refused: (h) => ({ status: "unknown", finding: `${h} refused the connection, so we couldn't see where the link goes.`, unavailable: true }),
  tls: (h) => ({ status: "amber", finding: `${h} has an invalid security certificate. Browsers warn about sites like this.` }),
  too_large: (h) => ({ status: "unknown", finding: `Couldn't read ${h}'s answer.`, unavailable: true }),
  network: (h) => ({ status: "unknown", finding: `Couldn't reach ${h} right now.`, unavailable: true }),
};

/** Turns a follow result into evidence rows. */
export function describe(url: string, f: { hops: Hop[]; finalUrl: string; outcome: FollowOutcome }): ToolResult[] {
  const rows: ToolResult[] = [];
  const startHost = hostOf(url);
  const endHost = hostOf(f.finalUrl);
  const redirects = Math.max(0, f.hops.length - (f.outcome.kind === "reached" ? 1 : 0));
  const leftSite = siteOf(url) !== siteOf(f.finalUrl);

  if (f.outcome.kind === "error") {
    const { status, finding, unavailable } = ERROR_FINDING[f.outcome.error.kind](endHost);
    const prefix = redirects > 0 ? `This link redirects ${plural(redirects, "time")} to ${endHost}. ` : "";
    rows.push(row(meta, { status, finding: prefix + finding, evidence: chainEvidence(f.hops, f.finalUrl), unavailable }));
  } else if (f.outcome.kind === "loop") {
    rows.push(row(meta, { status: "amber", finding: `This link redirects in a loop and never reaches a page.`, evidence: chainEvidence(f.hops, f.finalUrl) }));
  } else if (f.outcome.kind === "too_many") {
    rows.push(
      row(meta, {
        status: "amber",
        finding: `This link redirects more than ${MAX_HOPS} times. We stopped following it at ${endHost}.`,
        evidence: chainEvidence(f.hops, f.finalUrl),
      }),
    );
  } else {
    const last = f.hops.at(-1)!;
    const answer = last.status >= 400 ? ` The site answered with error ${last.status}.` : "";
    const finding =
      redirects === 0
        ? `This link goes straight to ${endHost}. It doesn't redirect.${answer}`
        : `This link redirects ${plural(redirects, "time")} and ends at ${endHost}${leftSite ? `, a different site from ${startHost}` : ""}.${answer}`;
    rows.push(row(meta, { status: leftSite ? "amber" : "unknown", finding, evidence: chainEvidence(f.hops, f.finalUrl) }));
  }

  const shortener = [url, ...f.hops.map((h) => h.url)].map(hostOf).find((h) => SHORTENERS.has(h.replace(/^www\./, "")));
  if (shortener) {
    rows.push(
      row(meta, {
        name: "Link shortener",
        kind: "pattern",
        status: "amber",
        finding: `The link uses a URL shortener (${shortener}), which hides where it really goes. Real companies use shorteners too, so this alone isn't proof of a scam.`,
        evidence: displayUrl(url),
        source: "Known URL shortener list",
      }),
    );
  }
  return rows;
}

export async function run(input: { url: string }, deps: ToolDeps): Promise<FollowResult> {
  const f = await follow(input.url, deps);
  return { ...f, rows: describe(input.url, f) };
}
