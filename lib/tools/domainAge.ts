import { domainInfo, RESERVED_TLDS } from "@/lib/net/domain";
import { classifyNetError, fetchJson } from "@/lib/net/http";
import { row, timeLeft, type ToolDeps } from "./deps";
import type { ToolMeta, ToolResult } from "./types";

/**
 * When was the domain registered? RDAP (no key), found through the IANA bootstrap file.
 * Under 30 days = red, under 180 = amber, older = neutral (never green). "Doesn't exist" (red) only if the registry says
 * not found AND DNS has no records. TLDs without RDAP (e.g. .ng) = unknown, never red.
 */
export const meta: ToolMeta = {
  id: "domain-age",
  name: "Domain registration",
  kind: "fact",
  source: "RDAP registry lookup",
};

export const BOOTSTRAP_URL = "https://data.iana.org/rdap/dns.json";
const BOOTSTRAP_TTL_MS = 12 * 60 * 60 * 1000;
const RDAP_CAP_MS = 3500;

type Bootstrap = { services?: Array<[string[], string[]]> };
let bootstrap: { at: number; map: Map<string, string> } | null = null;

/** Test helper. */
export function resetBootstrap() {
  bootstrap = null;
}

async function rdapServerFor(tld: string, deps: ToolDeps): Promise<string | null> {
  if (!bootstrap || Date.now() - bootstrap.at > BOOTSTRAP_TTL_MS) {
    const res = await fetchJson<Bootstrap>(deps.http, {
      url: BOOTSTRAP_URL,
      method: "GET",
      headers: { accept: "application/json" },
      timeoutMs: timeLeft(deps, 2500),
      maxBytes: 1024 * 1024,
    });
    if (res.status !== 200 || !res.json?.services) throw new Error("RDAP bootstrap unavailable");
    const map = new Map<string, string>();
    for (const [tlds, urls] of res.json.services) {
      const url = urls.find((u) => u.startsWith("https://")) ?? urls[0];
      if (url) for (const t of tlds) map.set(t.toLowerCase(), url.endsWith("/") ? url : `${url}/`);
    }
    bootstrap = { at: Date.now(), map };
  }
  return bootstrap.map.get(tld) ?? null;
}

export function humanAge(days: number): string {
  if (days < 1) return "today";
  if (days < 60) return `${days} day${days === 1 ? "" : "s"} ago`;
  if (days < 730) return `${Math.floor(days / 30.44)} months ago`;
  return `${Math.floor(days / 365.25)} years ago`;
}

interface RdapDomain {
  events?: Array<{ eventAction?: string; eventDate?: string }>;
  entities?: Array<{ roles?: string[]; vcardArray?: [string, Array<[string, unknown, string, unknown]>] }>;
}

function registrarOf(r: RdapDomain): string | null {
  const ent = r.entities?.find((e) => e.roles?.includes("registrar"));
  const fn = ent?.vcardArray?.[1]?.find((v) => v[0] === "fn");
  return typeof fn?.[3] === "string" ? fn[3] : null;
}

export async function run(input: { host: string }, deps: ToolDeps): Promise<ToolResult[]> {
  const d = domainInfo(input.host);
  if (d.isIp) {
    return [row(meta, { status: "unknown", finding: "This link uses a bare IP address, so there's no domain registration to look up.", evidence: d.host })];
  }
  if (RESERVED_TLDS.has(d.tld)) {
    return [
      row(meta, {
        status: "red",
        finding: `${d.unicodeHost} can't exist: .${d.tld} is a reserved name that never works on the internet.`,
        evidence: `.${d.tld} · reserved by IANA (RFC 2606 / RFC 6761)`,
        source: "IANA special-use domain names",
      }),
    ];
  }
  if (d.sharedHost) {
    return [
      row(meta, {
        status: "amber",
        finding: `This site is on ${d.sharedHost}, a free hosting service where anyone can publish a page in minutes. The site's own age can't be checked.`,
        evidence: d.unicodeHost,
        source: "Second Look's list of free hosting services",
      }),
    ];
  }
  const domain = d.registrable;
  if (!domain) return [row(meta, { status: "unknown", finding: `Couldn't tell which domain ${d.unicodeHost} belongs to.`, evidence: d.host })];

  let server: string | null;
  try {
    server = await rdapServerFor(d.tld, deps);
  } catch {
    return [row(meta, { status: "unknown", finding: "Couldn't check domain age right now.", evidence: domain, unavailable: true })];
  }
  if (!server) {
    return [
      row(meta, {
        status: "unknown",
        finding: `The .${d.tld} registry doesn't offer RDAP lookups, so we couldn't check when ${domain} was registered.`,
        evidence: domain,
        source: "IANA RDAP bootstrap",
      }),
    ];
  }
  const source = `RDAP · ${new URL(server).hostname}`;
  let res: { status: number; json: RdapDomain | null };
  try {
    res = await fetchJson<RdapDomain>(deps.http, {
      url: `${server}domain/${encodeURIComponent(domain)}`,
      method: "GET",
      headers: { accept: "application/rdap+json, application/json" },
      timeoutMs: timeLeft(deps, RDAP_CAP_MS),
    });
  } catch (err) {
    const e = classifyNetError(err);
    return [row(meta, { status: "unknown", finding: `Couldn't check domain age right now${e.kind === "timeout" ? " (the registry was slow)" : ""}.`, evidence: domain, source, unavailable: true })];
  }

  if (res.status === 404) {
    const records = await deps.dns(domain, timeLeft(deps, 2000)).catch(() => null);
    if (records === false) {
      return [
        row(meta, {
          status: "red",
          finding: `${domain} doesn't exist: the registry has no record of it and it has no DNS records.`,
          evidence: `${domain} · RDAP: not found · DNS: no records`,
          source: `${source} + DNS`,
        }),
      ];
    }
    return [
      row(meta, {
        status: "unknown",
        finding:
          records === true
            ? `The registry has no record of ${domain}, but it still has DNS records, so we can't tell its age.`
            : `The registry has no record of ${domain}, and DNS didn't answer, so we can't tell if it exists.`,
        evidence: domain,
        source,
        ...(records === true ? {} : { unavailable: true }),
      }),
    ];
  }
  if (res.status !== 200 || !res.json) {
    return [row(meta, { status: "unknown", finding: "Couldn't check domain age right now.", evidence: domain, source, unavailable: true })];
  }

  const reg = res.json.events?.find((e) => /^registration$/i.test(e.eventAction ?? ""))?.eventDate;
  const when = reg ? new Date(reg) : null;
  if (!when || Number.isNaN(when.getTime())) {
    return [row(meta, { status: "unknown", finding: `The registry doesn't publish when ${domain} was registered.`, evidence: domain, source })];
  }
  const days = Math.max(0, Math.floor((deps.now().getTime() - when.getTime()) / 86_400_000));
  const date = when.toISOString().slice(0, 10);
  const registrar = registrarOf(res.json);
  // Old isn't reassuring on its own (phishing sites are often old domains reused or hacked), so
  // over 180 days is neutral. Green is kept for an official-website match only.
  const status = days < 30 ? "red" : days < 180 ? "amber" : "unknown";
  const note = status === "red" ? " Scam sites are often days old." : status === "amber" ? " That's quite new." : "";
  return [
    row(meta, {
      status,
      finding: `${domain} was registered ${humanAge(days)} (${date}).${note}`,
      evidence: [`${domain}`, `registered ${date}`, registrar ? `registrar: ${registrar}` : null].filter(Boolean).join(" · "),
      source,
    }),
  ];
}
