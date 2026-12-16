import { describe, expect, it } from "vitest";
import { NetError } from "@/lib/net/http";
import { isToolResult } from "@/lib/tools/types";
import { MAX_HOPS, run } from "@/lib/tools/linkFollower";
import { fakeHttp, ok, redirect, testDeps } from "./helpers";

describe("link follower", () => {
  it("reports a link that doesn't redirect as neutral", async () => {
    const http = fakeHttp({ "https://www.dhl.com/": ok() });
    const r = await run({ url: "https://www.dhl.com/" }, testDeps({ http }));
    expect(r.outcome.kind).toBe("reached");
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ kind: "fact", status: "unknown" });
    expect(r.rows[0].finding).toBe("This link goes straight to www.dhl.com. It doesn't redirect.");
    // HEAD only: no GET, no body.
    expect(http.calls.map((c) => c.method)).toEqual(["HEAD"]);
    expect(http.calls.every((c) => !c.readBody)).toBe(true);
  });

  it("follows a redirect chain and names where it ends", async () => {
    const http = fakeHttp({
      "https://bit.ly/3abc": redirect("https://track.example/r?utm_source=sms"),
      "https://track.example/r?utm_source=sms": redirect("https://go.example/x", 302),
      "https://go.example/x": redirect("https://dhl-fee.example/pay"),
      "https://dhl-fee.example/pay": ok(),
    });
    const r = await run({ url: "https://bit.ly/3abc" }, testDeps({ http }));
    expect(r.hops).toHaveLength(4);
    expect(r.finalUrl).toBe("https://dhl-fee.example/pay");
    expect(r.rows[0]).toMatchObject({ kind: "fact", status: "amber" });
    expect(r.rows[0].finding).toBe("This link redirects 3 times and ends at dhl-fee.example, a different site from bit.ly.");
    // Tracking parameters are stripped from what the UI shows.
    expect(r.rows[0].evidence).not.toContain("utm_source");
    expect(r.rows[0].evidence).toContain("https://track.example/r (302)");
  });

  it("calls a URL shortener a pattern, not proof of fraud", async () => {
    const http = fakeHttp({ "https://bit.ly/3abc": redirect("https://www.dhl.com/"), "https://www.dhl.com/": ok() });
    const r = await run({ url: "https://bit.ly/3abc" }, testDeps({ http }));
    const shortener = r.rows.find((x) => x.name === "Link shortener");
    expect(shortener).toMatchObject({ kind: "pattern", status: "amber" });
    expect(shortener?.finding).toMatch(/isn't proof of a scam/);
  });

  it("falls back to a headers-only GET when HEAD is refused", async () => {
    const http = fakeHttp({
      "HEAD https://a.example/": ok(405),
      "GET https://a.example/": redirect("https://b.example/"),
      "https://b.example/": ok(),
    });
    const r = await run({ url: "https://a.example/" }, testDeps({ http }));
    expect(http.calls.map((c) => `${c.method} ${c.url}`)).toEqual(["HEAD https://a.example/", "GET https://a.example/", "HEAD https://b.example/"]);
    expect(http.calls.every((c) => !c.readBody)).toBe(true);
    expect(r.finalUrl).toBe("https://b.example/");
  });

  it("follows a Refresh header without reading the page", async () => {
    const http = fakeHttp({
      "https://a.example/": { status: 200, headers: { refresh: "0; url=https://b.example/" } },
      "https://b.example/": ok(),
    });
    const r = await run({ url: "https://a.example/" }, testDeps({ http }));
    expect(r.finalUrl).toBe("https://b.example/");
  });

  it("detects a redirect loop", async () => {
    const http = fakeHttp({ "https://a.example/": redirect("https://b.example/"), "https://b.example/": redirect("https://a.example/") });
    const r = await run({ url: "https://a.example/" }, testDeps({ http }));
    expect(r.outcome.kind).toBe("loop");
    expect(r.rows[0]).toMatchObject({ status: "amber" });
    expect(r.rows[0].finding).toMatch(/loop/);
  });

  it(`stops after ${MAX_HOPS} redirects`, async () => {
    const routes = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`https://h${i}.example/`, redirect(`https://h${i + 1}.example/`)]));
    const http = fakeHttp(routes);
    const r = await run({ url: "https://h0.example/" }, testDeps({ http }));
    expect(r.outcome.kind).toBe("too_many");
    expect(http.calls).toHaveLength(MAX_HOPS + 1);
    expect(r.rows[0].finding).toMatch(/more than 5 times/);
  });

  it.each(["http://127.0.0.1/admin", "http://169.254.169.254/latest/meta-data/", "http://[::1]/", "http://2130706433/"])(
    "refuses a redirect to %s without ever requesting it",
    async (target) => {
      const http = fakeHttp({ "https://evil.example/": redirect(target) });
      const r = await run({ url: "https://evil.example/" }, testDeps({ http }));
      expect(r.outcome).toMatchObject({ kind: "error", error: { kind: "blocked" } });
      expect(http.calls.map((c) => c.url)).toEqual(["https://evil.example/"]);
      expect(r.rows[0]).toMatchObject({ status: "amber" });
      expect(r.rows[0].finding).toMatch(/private or local network address/);
    },
  );

  it("refuses a non-http redirect", async () => {
    const http = fakeHttp({ "https://evil.example/": redirect("file:///etc/passwd") });
    const r = await run({ url: "https://evil.example/" }, testDeps({ http }));
    expect(r.outcome).toMatchObject({ kind: "error", error: { kind: "bad_url" } });
    expect(http.calls).toHaveLength(1);
  });

  it("is honest, never red, when a site doesn't resolve or times out", async () => {
    const http = fakeHttp({ "https://slow.example/": new NetError("timeout", "slow") });
    const gone = await run({ url: "https://gone.example/" }, testDeps());
    const slow = await run({ url: "https://slow.example/" }, testDeps({ http }));
    expect(gone.rows[0]).toMatchObject({ status: "unknown" });
    expect(gone.rows[0].finding).toMatch(/doesn't resolve/);
    expect(slow.rows[0]).toMatchObject({ status: "unknown" });
    expect(slow.rows[0].finding).toMatch(/Couldn.t reach slow\.example right now/);
    expect(slow.rows[0].unavailable).toBe(true);
    expect(gone.rows[0].unavailable).toBeUndefined();
  });

  it("stays within its time budget", async () => {
    const r = await run({ url: "https://a.example/" }, testDeps({ deadline: Date.now() - 1 }));
    expect(r.outcome.kind).toBe("error");
    expect(r.rows.every(isToolResult)).toBe(true);
    expect(r.rows[0].status).toBe("unknown");
  });
});
