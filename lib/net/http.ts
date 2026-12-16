import dns, { type LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import { brand } from "@/lib/brand";
import { isIpLiteral, isPublicIp } from "./address";

/**
 * The only way a tool talks to the network. Every request:
 * - is http(s) only, to a public IP (checked again on every DNS answer, so a redirect or a
 *   rebinding DNS record can't point it at 127.0.0.1, 10.x or 169.254.169.254);
 * - has a hard deadline and a body size cap;
 * - sends a fixed user agent naming the project, and no cookies.
 * Header-only requests never read the body (CLAUDE.md rule a). Redirects are never followed
 * here: callers follow them by hand, one checked hop at a time.
 */
export const USER_AGENT = `${brand.name.replace(/\s+/g, "")}/0.2 (scam message checker; +https://github.com/Paulo-byt/Second-Look)`;

export interface HttpRequest {
  url: string;
  method: "GET" | "HEAD" | "POST";
  headers?: Record<string, string>;
  body?: string;
  /** Hard deadline for the whole request, connect to last byte. */
  timeoutMs: number;
  /** Read the body (trusted JSON APIs only). Default false: headers only. */
  readBody?: boolean;
  /** Body size cap in bytes when readBody is set. Default 512 KB. */
  maxBytes?: number;
}

export interface HttpResponse {
  status: number;
  /** Lower-case header names; repeated headers joined with ", ". */
  headers: Record<string, string>;
  body?: string;
}

export type HttpFn = (req: HttpRequest) => Promise<HttpResponse>;

export type NetErrorKind = "blocked" | "bad_url" | "dns" | "timeout" | "refused" | "tls" | "too_large" | "network";

/** A network failure with a kind the tools can explain in plain English. Never contains a key or a body. */
export class NetError extends Error {
  constructor(
    readonly kind: NetErrorKind,
    message: string,
    readonly code?: string,
  ) {
    super(message);
    this.name = "NetError";
  }
}

/** Throws unless the URL is http(s) to a hostname or a public IP literal. */
export function assertFetchableUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new NetError("bad_url", "not a valid URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new NetError("bad_url", `scheme ${url.protocol} is not followed`);
  // WHATWG URL already turned tricks like http://2130706433/ or 0x7f.1 into 127.0.0.1.
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!host) throw new NetError("bad_url", "no host");
  if (isIpLiteral(host) && !isPublicIp(host)) throw new NetError("blocked", `${host} is not a public address`);
  if (/^localhost$|\.localhost$|\.local$|\.internal$/i.test(host)) throw new NetError("blocked", `${host} is a local name`);
  return url;
}

type LookupFn = typeof dns.lookup;
type LookupCallback = (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void;

/**
 * DNS lookup that refuses non-public answers. Passed to http.request as `lookup`, so it runs
 * at connect time for the exact address used: no gap between checking and connecting.
 * If any answer is private, the whole lookup fails (mixed answers are a rebinding trick).
 */
export function guardedLookup(resolve: LookupFn = dns.lookup) {
  return (hostname: string, options: dns.LookupOptions, callback: LookupCallback) => {
    resolve(hostname, { all: true, verbatim: true }, (err, addresses) => {
      if (err) return callback(err, []);
      let list = addresses as LookupAddress[];
      if (options?.family === 4 || options?.family === 6) list = list.filter((a) => a.family === options.family);
      if (!list.length) return callback(Object.assign(new Error(`no address for ${hostname}`), { code: "ENOTFOUND" }), []);
      const bad = list.find((a) => !isPublicIp(a.address));
      if (bad) return callback(new NetError("blocked", `${hostname} resolves to a non-public address (${bad.address})`), []);
      if (options?.all) callback(null, list);
      else callback(null, list[0].address, list[0].family);
    });
  };
}

const TLS_CODES = /CERT|SSL|TLS|SELF_SIGNED|UNABLE_TO_VERIFY|ERR_TLS/;

export function classifyNetError(err: unknown): NetError {
  if (err instanceof NetError) return err;
  const e = err as { code?: string; name?: string; message?: string };
  const code = e?.code ?? "";
  if (code === "ENOTFOUND" || code === "EAI_AGAIN" || code === "ENODATA") return new NetError("dns", "the domain doesn't resolve", code);
  if (code === "ECONNREFUSED" || code === "ECONNRESET" || code === "EHOSTUNREACH" || code === "ENETUNREACH") return new NetError("refused", "the server refused the connection", code);
  if (code === "ETIMEDOUT" || e?.name === "TimeoutError" || e?.name === "AbortError") return new NetError("timeout", "the server didn't answer in time", code);
  if (TLS_CODES.test(code)) return new NetError("tls", "the site's security certificate isn't valid", code);
  return new NetError("network", "network error", code || undefined);
}

function flatten(headers: http.IncomingHttpHeaders): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) if (v !== undefined) out[k.toLowerCase()] = Array.isArray(v) ? v.join(", ") : v;
  return out;
}

/** The real transport (node:http/https). Tests inject a fake HttpFn instead. */
export const nodeHttp: HttpFn = (req) =>
  new Promise<HttpResponse>((resolve, reject) => {
    let url: URL;
    try {
      url = assertFetchableUrl(req.url);
    } catch (err) {
      return reject(err);
    }
    const mod = url.protocol === "https:" ? https : http;
    let settled = false;
    const done = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn();
    };
    const request = mod.request(
      url,
      {
        method: req.method,
        headers: { "user-agent": USER_AGENT, accept: "*/*", ...(req.headers ?? {}) },
        lookup: guardedLookup() as unknown as typeof dns.lookup,
        agent: false,
        timeout: req.timeoutMs,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const headers = flatten(res.headers);
        if (!req.readBody || req.method === "HEAD") {
          // Headers only: drop the connection before any of the body is read.
          res.destroy();
          return done(() => resolve({ status, headers }));
        }
        const max = req.maxBytes ?? 512 * 1024;
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (c: Buffer) => {
          size += c.length;
          if (size > max) {
            res.destroy();
            done(() => reject(new NetError("too_large", `response over ${max} bytes`)));
            return;
          }
          chunks.push(c);
        });
        res.on("end", () => done(() => resolve({ status, headers, body: Buffer.concat(chunks).toString("utf8") })));
        res.on("error", (err) => done(() => reject(classifyNetError(err))));
      },
    );
    const timer = setTimeout(() => {
      request.destroy();
      done(() => reject(new NetError("timeout", "the server didn't answer in time")));
    }, Math.max(1, req.timeoutMs));
    request.on("timeout", () => request.destroy(Object.assign(new Error("socket timeout"), { code: "ETIMEDOUT" })));
    request.on("error", (err) => done(() => reject(classifyNetError(err))));
    if (req.body) request.write(req.body);
    request.end();
  });

/**
 * GET JSON from a trusted API (RDAP, Safe Browsing, Wikidata), following at most a few
 * redirects by hand so every hop goes through the same checks.
 */
export async function fetchJson<T = unknown>(
  httpFn: HttpFn,
  req: Omit<HttpRequest, "readBody"> & { maxRedirects?: number },
): Promise<{ status: number; json: T | null }> {
  let url = req.url;
  const deadline = Date.now() + req.timeoutMs;
  for (let hop = 0; hop <= (req.maxRedirects ?? 2); hop++) {
    const timeoutMs = deadline - Date.now();
    if (timeoutMs <= 0) throw new NetError("timeout", "the server didn't answer in time");
    const res = await httpFn({ ...req, url, timeoutMs, readBody: true });
    if (res.status >= 300 && res.status < 400 && res.headers.location && req.method === "GET") {
      url = new URL(res.headers.location, url).href;
      continue;
    }
    let json: T | null = null;
    try {
      json = res.body ? (JSON.parse(res.body) as T) : null;
    } catch {
      json = null;
    }
    return { status: res.status, json };
  }
  throw new NetError("network", "too many redirects");
}
