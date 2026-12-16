import { describe, expect, it } from "vitest";
import { NetError } from "@/lib/net/http";
import { ENDPOINT, run } from "@/lib/tools/safeBrowsing";
import { fakeHttp, json, testDeps } from "./helpers";

const KEY = "test-key-123";
const URL_ = `${ENDPOINT}?key=${KEY}`;

describe("Google Safe Browsing", () => {
  it("is unknown when no key is set, and makes no request", async () => {
    const http = fakeHttp({});
    const [r] = await run({ urls: ["https://a.example/"] }, testDeps({ http }));
    expect(r).toMatchObject({ status: "unknown", source: "Google Safe Browsing" });
    expect(r.finding).toMatch(/isn't set up/);
    expect(http.calls).toHaveLength(0);
  });

  it("is a red fact naming the threat type on a match", async () => {
    const http = fakeHttp({
      [`POST ${URL_}`]: json({ matches: [{ threatType: "SOCIAL_ENGINEERING", platformType: "ANY_PLATFORM", threat: { url: "https://bad.example/login?utm_source=x" } }] }),
    });
    const rows = await run({ urls: ["https://bad.example/login?utm_source=x", "https://ok.example/"] }, testDeps({ http, safeBrowsingKey: KEY }));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: "fact", status: "red" });
    expect(rows[0].finding).toBe("Google Safe Browsing lists this link as a phishing or deceptive site.");
    expect(rows[0].evidence).toBe("https://bad.example/login · SOCIAL_ENGINEERING");
    const body = JSON.parse(http.calls[0].body ?? "{}");
    expect(body.threatInfo.threatEntries).toEqual([{ url: "https://bad.example/login?utm_source=x" }, { url: "https://ok.example/" }]);
  });

  it("is NOT green when nothing matches: new scam sites often aren't listed yet", async () => {
    const http = fakeHttp({ [`POST ${URL_}`]: json({}) });
    const [r] = await run({ urls: ["https://new.example/"] }, testDeps({ http, safeBrowsingKey: KEY }));
    expect(r.status).toBe("unknown");
    expect(r.finding).toBe("Not on Google's known-threat list (new scam sites often aren't yet).");
  });

  it("is unknown on failure, and never shows the key", async () => {
    for (const reply of [new NetError("timeout", "slow"), json({ error: "bad key" }, 400)]) {
      const http = fakeHttp({ [`POST ${URL_}`]: reply });
      const [r] = await run({ urls: ["https://a.example/"] }, testDeps({ http, safeBrowsingKey: KEY }));
      expect(r.status).toBe("unknown");
      expect(r.finding).toBe("Couldn't check Google Safe Browsing right now.");
      expect(JSON.stringify(r)).not.toContain(KEY);
    }
  });
});
