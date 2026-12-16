import { findOfficialByName, isBrandName, isOfficialFor, OFFICIAL_SITES, sourceLabel, type OfficialEntry } from "@/lib/official/registry";
import { wikidataOfficialSite } from "@/lib/official/wikidata";
import { domainInfo } from "@/lib/net/domain";
import type { SenderType } from "@/lib/extract/schema";
import { row, timeLeft, type ToolDeps } from "./deps";
import type { ToolMeta, ToolResult } from "./types";

/**
 * Is the link on the claimed sender's official website? Official sites come ONLY from
 * data/official-sites.json or Wikidata P856 (rule b). Unconfirmed = say so; never guess.
 */
export const meta: ToolMeta = {
  id: "official-site",
  name: "Official website",
  kind: "fact",
  source: "Curated list and Wikidata (official website, P856)",
};

/** Sender types that are organisations with a website worth comparing. */
const ORG_TYPES: ReadonlySet<SenderType> = new Set(["bank", "courier", "government", "telecom", "employer", "crypto", "retailer", "other"]);

export interface Official {
  name: string;
  domains: string[];
  source: string;
}

/** The claimed sender's official site: curated list first, then Wikidata. null = unconfirmed. */
export async function resolveOfficial(
  sender: { name: string | null; type: SenderType },
  deps: ToolDeps,
  list: readonly OfficialEntry[] = OFFICIAL_SITES,
): Promise<Official | null | "error"> {
  // Never look up a short code or a number ("20232"): only a named brand.
  if (!isBrandName(sender.name)) return null;
  const entry = findOfficialByName(sender.name, list);
  if (entry) return { name: entry.name, domains: entry.domains, source: sourceLabel(entry) };
  if (!sender.name || !ORG_TYPES.has(sender.type)) return null;
  try {
    const wd = await wikidataOfficialSite(sender.name, deps.http, timeLeft(deps, 2500));
    return wd ? { name: wd.label, domains: wd.domains, source: `Wikidata ${wd.qid} (official website, P856)` } : null;
  } catch {
    return "error";
  }
}

export interface OfficialInput {
  sender: { name: string | null; type: SenderType };
  /** Each link as written, and where it ended up after redirects. */
  links: Array<{ url: string; host: string; finalHost: string | null }>;
  emailDomains: string[];
}

export function describe(official: Official | null | "error", input: OfficialInput): ToolResult[] {
  const name = input.sender.name;
  if (!isBrandName(name) || !ORG_TYPES.has(input.sender.type)) return [];
  if (official === "error") {
    return [row(meta, { status: "unknown", finding: `Couldn't look up ${name}'s official website right now.`, evidence: "", unavailable: true })];
  }
  if (!official) {
    return [
      row(meta, {
        status: "unknown",
        finding: `We couldn't confirm ${name}'s official website, so we can't compare the links with it. Don't assume a link is theirs.`,
        evidence: "",
      }),
    ];
  }
  const main = official.domains[0];
  const brandName = official.name;
  const src = official.source;
  const rows: ToolResult[] = [];

  for (const link of input.links) {
    const start = domainInfo(link.host).unicodeHost;
    const end = link.finalHost ? domainInfo(link.finalHost).unicodeHost : null;
    const startOk = isOfficialFor(link.host, official.domains);
    const endOk = link.finalHost ? isOfficialFor(link.finalHost, official.domains) : startOk;
    if (startOk && endOk) {
      rows.push(row(meta, { status: "green", finding: `This link goes to ${start}, ${brandName}'s official website.`, evidence: `${start} · official: ${official.domains.join(", ")}`, source: src }));
    } else if (!startOk && endOk && end) {
      rows.push(row(meta, { status: "green", finding: `This link ends at ${end}, ${brandName}'s official website.`, evidence: `${start} → ${end} · official: ${official.domains.join(", ")}`, source: src }));
    } else if (startOk && !endOk && end) {
      rows.push(
        row(meta, {
          status: "red",
          finding: `This link starts on ${brandName}'s site but ends at ${end}, which is not ${brandName}'s.`,
          evidence: `${start} → ${end} · official: ${official.domains.join(", ")}`,
          source: src,
        }),
      );
    } else {
      const shown = end && end !== start ? `${start} (ends at ${end})` : start;
      rows.push(
        row(meta, {
          status: "red",
          finding: `${brandName}'s official website is ${main}. This link goes to ${shown}, which is not ${brandName}'s.`,
          evidence: `link: ${shown} · official: ${official.domains.join(", ")}`,
          source: src,
        }),
      );
    }
  }

  for (const domain of input.emailDomains) {
    if (isOfficialFor(domain, official.domains)) {
      rows.push(row(meta, { status: "green", finding: `The email address is on ${domain}, ${brandName}'s official domain.`, evidence: domain, source: src }));
    } else {
      rows.push(
        row(meta, {
          status: "amber",
          finding: `${brandName}'s official website is ${main}. The email address is on ${domain}, which is not ${brandName}'s.`,
          evidence: `email: ${domain} · official: ${official.domains.join(", ")}`,
          source: src,
        }),
      );
    }
  }

  if (!rows.length) {
    rows.push(
      row(meta, {
        status: "unknown",
        finding: `${brandName}'s official website is ${main}. If you need to check anything, go there yourself instead of using what's in this message.`,
        evidence: official.domains.join(", "),
        source: src,
      }),
    );
  }
  return rows;
}

export async function run(input: OfficialInput, deps: ToolDeps): Promise<ToolResult[]> {
  if (!input.sender.name || !ORG_TYPES.has(input.sender.type)) return [];
  return describe(await resolveOfficial(input.sender, deps), input);
}
