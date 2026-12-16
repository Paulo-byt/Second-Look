import links from "@/data/demo/links.json";
import { refang } from "./defang";

/**
 * Demo links (data/demo/links.json): real reported phishing URLs plus official controls.
 * Stored defanged; refanged here, in memory only. Pure: safe in the browser.
 */
export interface DemoLink {
  id: string;
  /** Refanged, i.e. a working URL. Never render it as a clickable link. */
  url: string;
  brand: string;
  /** "reported": a real scam link from a message forwarded while testing (not a public feed). */
  kind: "phishing" | "official" | "reported";
  feed: string;
  fetchedOn: string;
}

export const DEMO_LINKS: readonly DemoLink[] = links.links.map((l) => ({ ...l, kind: l.kind as DemoLink["kind"], url: refang(l.url) }));

/** Real scam links from messages people reported while testing: used in test messages only. */
export const REPORTED_LINKS: readonly DemoLink[] = links.reported.map((l) => ({ ...l, kind: "reported" as const, url: refang(l.url) }));

const byId = new Map([...DEMO_LINKS, ...REPORTED_LINKS].map((l) => [l.id, l]));

export function demoLink(id: string): DemoLink {
  const l = byId.get(id);
  if (!l) throw new Error(`Unknown demo link "${id}" (data/demo/links.json)`);
  return l;
}

/** Replaces {{demo:<id>}} placeholders with the refanged demo URL. */
export function fillDemoLinks(text: string): string {
  return text.replace(/\{\{demo:([a-z0-9-]+)\}\}/g, (_m, id: string) => demoLink(id).url);
}

/** Normalised for comparison: no scheme, no www, no trailing slash, lower-case host. */
export function linkKey(url: string): string {
  return url.trim().replace(/^[a-z]+:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "").toLowerCase();
}

/** Replaces {{demo:<id>}} placeholders with the DEFANGED link, as stored: for showing a message on a page. */
export function fillDemoLinksDefanged(text: string): string {
  const stored = new Map([...links.links, ...links.reported].map((l) => [l.id, l.url]));
  return text.replace(/\{\{demo:([a-z0-9-]+)\}\}/g, (_m, id: string) => {
    const url = stored.get(id);
    if (!url) throw new Error(`Unknown demo link "${id}" (data/demo/links.json)`);
    return url;
  });
}
