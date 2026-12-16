import type { DnsFn } from "@/lib/net/dns";
import { NetError, type HttpFn, type HttpRequest, type HttpResponse } from "@/lib/net/http";
import type { ToolDeps } from "@/lib/tools/deps";

type Reply = HttpResponse | NetError | ((req: HttpRequest) => HttpResponse | NetError);

/**
 * A fake network: replies keyed by "METHOD url" or just "url" (any method).
 * Anything not listed fails as a DNS error. Records every request made.
 */
export function fakeHttp(routes: Record<string, Reply>): HttpFn & { calls: HttpRequest[] } {
  const calls: HttpRequest[] = [];
  const fn = (async (req: HttpRequest) => {
    calls.push(req);
    const r = routes[`${req.method} ${req.url}`] ?? routes[req.url];
    const out = typeof r === "function" ? r(req) : r;
    if (!out) throw new NetError("dns", "the domain doesn't resolve", "ENOTFOUND");
    if (out instanceof NetError) throw out;
    return out;
  }) as HttpFn & { calls: HttpRequest[] };
  fn.calls = calls;
  return fn;
}

export const redirect = (location: string, status = 301): HttpResponse => ({ status, headers: { location } });
export const ok = (status = 200): HttpResponse => ({ status, headers: {} });
export const json = (body: unknown, status = 200): HttpResponse => ({ status, headers: {}, body: JSON.stringify(body) });

export function testDeps(over: Partial<ToolDeps> & { http?: HttpFn; dns?: DnsFn } = {}): ToolDeps {
  return {
    http: fakeHttp({}),
    dns: async () => null,
    now: () => new Date("2026-12-16T12:00:00Z"),
    deadline: Date.now() + 60_000,
    ...over,
  };
}
