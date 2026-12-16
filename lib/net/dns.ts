import { Resolver } from "node:dns/promises";

/**
 * Does a domain have any DNS records? true / false, or null when DNS itself
 * failed (timeout, SERVFAIL): then nobody can say, and the tools say so.
 */
export type DnsFn = (domain: string, timeoutMs: number) => Promise<boolean | null>;

const NOT_FOUND = new Set(["ENOTFOUND", "ENODATA", "NXDOMAIN"]);

export const nodeDns: DnsFn = async (domain, timeoutMs) => {
  const resolver = new Resolver({ timeout: Math.max(300, Math.min(timeoutMs, 2500)), tries: 1 });
  const lookups = [
    resolver.resolveNs(domain),
    resolver.resolve4(domain),
    resolver.resolve6(domain),
    resolver.resolveMx(domain),
    resolver.resolveCname(domain),
  ];
  const results = await Promise.allSettled(lookups);
  if (results.some((r) => r.status === "fulfilled" && (r.value as unknown[]).length > 0)) return true;
  const codes = results.map((r) => (r.status === "rejected" ? String((r.reason as { code?: string })?.code ?? "") : "ENODATA"));
  return codes.every((c) => NOT_FOUND.has(c)) ? false : null;
};
