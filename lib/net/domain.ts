import { domainToASCII, domainToUnicode } from "node:url";
import { isIpLiteral } from "./address";

/**
 * Splits a host into the parts the tools reason about, without a full Public Suffix List:
 * - common two-level public suffixes (com.ng, co.uk, ...);
 * - free hosting services where anyone can publish a subdomain (vercel.app, ...). For those,
 *   the "site" is the user's subdomain, not the hosting company's domain.
 */
const MULTI_SUFFIXES = new Set(
  (
    "com.ng org.ng gov.ng edu.ng net.ng name.ng mil.ng sch.ng mobi.ng " +
    "co.uk org.uk gov.uk ac.uk me.uk ltd.uk plc.uk net.uk " +
    "com.gh gov.gh org.gh edu.gh co.ke or.ke go.ke ac.ke ne.ke co.za org.za gov.za ac.za net.za " +
    "co.ug co.tz co.zm co.zw com.et com.eg com.sa com.au net.au org.au gov.au com.br net.br gov.br " +
    "com.cn net.cn org.cn gov.cn com.mx gob.mx co.in net.in org.in gov.in firm.in co.jp ne.jp or.jp " +
    "com.tr gov.tr com.sg com.my com.ph com.pk com.hk com.tw co.nz co.il co.kr com.ar com.co com.pe " +
    "com.vn co.id co.th com.ua com.pl " +
    // Registry-run second levels that anyone can register under (PSL private section).
    "us.com uk.com eu.com com.de eu.org za.com br.com cn.com"
  ).split(" "),
);

/** Free hosting where anyone can publish a site in minutes. Ordered longest first when matched. */
export const SHARED_HOSTING = [
  "vercel.app", "netlify.app", "pages.dev", "workers.dev", "github.io", "gitbook.io", "gitlab.io",
  "web.app", "firebaseapp.com", "blogspot.com", "weebly.com", "weeblysite.com", "wixsite.com", "wixstudio.com",
  "square.site", "onrender.com", "herokuapp.com", "azurewebsites.net", "azurestaticapps.net", "glitch.me",
  "repl.co", "replit.app", "replit.dev", "ngrok-free.app", "ngrok.io", "ngrok.app", "r2.dev", "webflow.io",
  "framer.app", "framer.website", "godaddysites.com", "myshopify.com", "cpanel.site", "000webhostapp.com",
  "wordpress.com", "carrd.co", "ipfs.io", "dweb.link", "surge.sh", "fly.dev", "railway.app", "glide.page",
  "my.canva.site", "canva.site", "sites.google.com", "appspot.com", "translate.goog", "jimdosite.com",
  "mystrikingly.com", "tilda.ws", "notion.site", "start.page", "linktr.ee", "lovable.app", "bolt.host",
].sort((a, b) => b.length - a.length);

/** IANA special-use names that can never exist on the public internet (RFC 2606, RFC 6761). */
export const RESERVED_TLDS = new Set(["example", "invalid", "test", "localhost"]);

export interface DomainInfo {
  /** Lower-case ASCII (punycode) host, no brackets or trailing dot. */
  host: string;
  /** The same host as people see it (xn-- decoded). */
  unicodeHost: string;
  isIp: boolean;
  tld: string;
  /** Public suffix used, e.g. "com", "com.ng", or a hosting service like "vercel.app". */
  suffix: string;
  /** Registrable domain, e.g. "example.com.ng". For a hosting service, the user's site. null for IPs. */
  registrable: string | null;
  /** The hosting service, when the site lives on one. */
  sharedHost: string | null;
  /** Labels left of the registrable domain, e.g. ["paypal", "com-us"]. */
  subdomainLabels: string[];
  /** The label that names the site, e.g. "dhl-express-dev" or "qubetracker". */
  siteLabel: string;
}

export function asciiHost(host: string): string {
  const h = host.trim().replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
  if (isIpLiteral(h)) return h;
  return domainToASCII(h) || h;
}

export function domainInfo(rawHost: string): DomainInfo {
  const host = asciiHost(rawHost);
  const unicodeHost = isIpLiteral(host) ? host : domainToUnicode(host) || host;
  if (isIpLiteral(host)) {
    return { host, unicodeHost, isIp: true, tld: "", suffix: "", registrable: null, sharedHost: null, subdomainLabels: [], siteLabel: host };
  }
  const labels = host.split(".").filter(Boolean);
  const tld = labels.at(-1) ?? "";

  const shared = SHARED_HOSTING.find((s) => host.endsWith(`.${s}`));
  if (shared) {
    const before = host.slice(0, -shared.length - 1).split(".").filter((l) => l && l !== "www");
    // The site is named by its leftmost label (some hosts add region labels, e.g. ".5.azurestaticapps.net").
    const siteLabel = before[0] ?? "";
    return {
      host, unicodeHost, isIp: false, tld, suffix: shared, sharedHost: shared,
      registrable: `${before.join(".")}.${shared}`, subdomainLabels: before.slice(1), siteLabel,
    };
  }

  const two = labels.slice(-2).join(".");
  const suffix = labels.length >= 3 && MULTI_SUFFIXES.has(two) ? two : tld;
  const suffixLen = suffix.split(".").length;
  if (labels.length <= suffixLen) {
    return { host, unicodeHost, isIp: false, tld, suffix, registrable: null, sharedHost: null, subdomainLabels: [], siteLabel: labels[0] ?? "" };
  }
  const registrable = labels.slice(-(suffixLen + 1)).join(".");
  return {
    host, unicodeHost, isIp: false, tld, suffix, registrable, sharedHost: null,
    subdomainLabels: labels.slice(0, -(suffixLen + 1)).filter((l) => l !== "www"),
    siteLabel: labels.at(-(suffixLen + 1)) ?? "",
  };
}

/** true when `host` is `domain` or a subdomain of it. */
export function isSameOrSubdomain(host: string, domain: string): boolean {
  const h = asciiHost(host);
  const d = asciiHost(domain);
  return h === d || h.endsWith(`.${d}`);
}
