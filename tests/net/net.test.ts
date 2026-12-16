import type { LookupAddress } from "node:dns";
import { describe, expect, it } from "vitest";
import { isIpLiteral, isPublicIp } from "@/lib/net/address";
import { domainInfo } from "@/lib/net/domain";
import { assertFetchableUrl, classifyNetError, guardedLookup, NetError, USER_AGENT } from "@/lib/net/http";
import { displayRawLink, displayUrl, scrubLinks } from "@/lib/net/url";
import { defang, refang } from "@/lib/demo/defang";

describe("isPublicIp (SSRF guard)", () => {
  it.each([
    "127.0.0.1", "10.0.0.5", "172.16.3.4", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0",
    "192.0.2.10", "198.51.100.7", "203.0.113.9", "224.0.0.1", "255.255.255.255",
    "::1", "::", "fe80::1", "fc00::1", "fd12:3456::1", "::ffff:127.0.0.1", "::ffff:169.254.169.254", "2001:db8::1", "64:ff9b::7f00:1",
  ])("refuses %s", (ip) => expect(isPublicIp(ip)).toBe(false));

  it.each(["8.8.8.8", "1.1.1.1", "41.58.0.1", "2606:4700:4700::1111", "2a00:1450:4001::200e"])("allows %s", (ip) =>
    expect(isPublicIp(ip)).toBe(true),
  );

  it("knows IP literals from names", () => {
    expect(isIpLiteral("127.0.0.1")).toBe(true);
    expect(isIpLiteral("::1")).toBe(true);
    expect(isIpLiteral("dhl.com")).toBe(false);
  });
});

describe("assertFetchableUrl", () => {
  it.each([
    ["http://127.0.0.1/admin", "blocked"],
    ["http://169.254.169.254/latest/meta-data/", "blocked"],
    ["http://2130706433/", "blocked"], // decimal 127.0.0.1
    ["http://0x7f.1/", "blocked"], // hex 127.0.0.1
    ["http://[::1]:8080/", "blocked"],
    ["http://localhost:3000/", "blocked"],
    ["http://printer.local/", "blocked"],
    ["file:///etc/passwd", "bad_url"],
    ["javascript:alert(1)", "bad_url"],
    ["ftp://example.com/", "bad_url"],
    ["not a url", "bad_url"],
  ])("refuses %s", (url, kind) => {
    expect(() => assertFetchableUrl(url)).toThrow(NetError);
    try {
      assertFetchableUrl(url);
    } catch (e) {
      expect((e as NetError).kind).toBe(kind);
    }
  });

  it("allows public http(s) links", () => {
    expect(assertFetchableUrl("https://www.dhl.com/track").hostname).toBe("www.dhl.com");
    expect(assertFetchableUrl("http://8.8.8.8/").hostname).toBe("8.8.8.8");
  });
});

describe("guardedLookup (checked at connect time, so DNS can't point a request inside)", () => {
  const resolver = (answers: LookupAddress[]) =>
    ((_h: string, _o: unknown, cb: (err: null, a: LookupAddress[]) => void) => cb(null, answers)) as never;
  const lookup = (answers: LookupAddress[]) =>
    new Promise<{ err: Error | null; address: unknown }>((resolve) =>
      guardedLookup(resolver(answers))("evil.example", {}, (err, address) => resolve({ err, address })),
    );

  it("refuses a name that resolves to 127.0.0.1", async () => {
    const r = await lookup([{ address: "127.0.0.1", family: 4 }]);
    expect(r.err).toBeInstanceOf(NetError);
    expect((r.err as NetError).kind).toBe("blocked");
  });

  it("refuses a name that resolves to the cloud metadata address", async () => {
    const r = await lookup([{ address: "169.254.169.254", family: 4 }]);
    expect((r.err as NetError).kind).toBe("blocked");
  });

  it("refuses mixed public and private answers (a DNS rebinding trick)", async () => {
    const r = await lookup([{ address: "93.184.216.34", family: 4 }, { address: "10.0.0.1", family: 4 }]);
    expect((r.err as NetError).kind).toBe("blocked");
  });

  it("passes public answers through", async () => {
    const r = await lookup([{ address: "93.184.216.34", family: 4 }]);
    expect(r.err).toBeNull();
    expect(r.address).toBe("93.184.216.34");
  });
});

describe("network helpers", () => {
  it("classifies errors into plain kinds", () => {
    expect(classifyNetError({ code: "ENOTFOUND" }).kind).toBe("dns");
    expect(classifyNetError({ code: "ECONNREFUSED" }).kind).toBe("refused");
    expect(classifyNetError({ code: "CERT_HAS_EXPIRED" }).kind).toBe("tls");
    expect(classifyNetError({ name: "TimeoutError" }).kind).toBe("timeout");
    expect(classifyNetError(new Error("?")).kind).toBe("network");
  });

  it("sends a fixed user agent naming the project", () => {
    expect(USER_AGENT).toMatch(/^SecondLook\/\S+ \(scam message checker; \+https:\/\/github\.com\//);
  });
});

describe("domainInfo", () => {
  it("finds the registrable domain, including two-part endings", () => {
    expect(domainInfo("www.dhl.com")).toMatchObject({ registrable: "dhl.com", tld: "com", subdomainLabels: [] });
    expect(domainInfo("ibank.gtbank.com.ng")).toMatchObject({ registrable: "gtbank.com.ng", suffix: "com.ng" });
    expect(domainInfo("dhl.com.track-x.top")).toMatchObject({ registrable: "track-x.top", subdomainLabels: ["dhl", "com"] });
  });

  it("treats free hosting subdomains as their own sites", () => {
    expect(domainInfo("dhl-parcel-test.firebaseapp.com")).toMatchObject({ sharedHost: "firebaseapp.com", registrable: "dhl-parcel-test.firebaseapp.com" });
  });

  it("shows punycode in Unicode", () => {
    expect(domainInfo("xn--pypal-4ve.com").unicodeHost).toBe("pаypal.com");
  });
});

describe("links shown in the UI", () => {
  it("strips tracking and referral parameters, keeping the rest", () => {
    expect(displayUrl("https://mybet.example/promo?utm_source=sms&ref=abc123&fbclid=x&id=42")).toBe("https://mybet.example/promo?id=42");
  });

  it("keeps an obfuscated link as written, minus tracking", () => {
    expect(displayRawLink("hxxps://bad[.]example/x?utm_medium=sms")).toBe("hxxps://bad[.]example/x");
  });

  it("drops referral codes such as ?c= (a live leak: ?c=<referral code> in the bot's trace)", () => {
    expect(displayUrl("https://miner.example/register?c=gamerush0522")).toBe("https://miner.example/register");
    expect(displayUrl("https://x.example/?cid=1&ref_code=2&invite_code=3&inviter=4&page=5")).toBe("https://x.example/?page=5");
  });

  it("scrubs every link inside a sentence, with or without a scheme, defanged or not", () => {
    expect(scrubLinks("Go to https://miner.example/r?c=abc&page=2. Then pay.")).toBe("Go to https://miner.example/r?page=2. Then pay.");
    expect(scrubLinks("It opens miner.example/r?ref=abc and asks for USDT")).toBe("It opens miner.example/r and asks for USDT");
    expect(scrubLinks("See hxxps://miner[.]example/x?utm_source=sms, then")).toBe("See hxxps://miner[.]example/x, then");
    expect(scrubLinks("Two: a.example?c=1 and b.example/p?id=7&fbclid=z")).toBe("Two: a.example and b.example/p?id=7");
    // No link, or no query: unchanged.
    for (const s of ["Why? Because.", "Is it 45.00? Yes.", "mail me at a@b.example?", "https://ok.example/path"]) expect(scrubLinks(s)).toBe(s);
  });
});

describe("defanged demo links", () => {
  it.each(["https://dhl.example/track?id=1", "http://www.paypal.example/", "https://a.b.example/[.]x", "hxxp://already.example"])(
    "round-trips %s",
    (url) => {
      const d = defang(url);
      expect(d).not.toMatch(/https?:\/\//);
      expect(refang(d)).toBe(url);
    },
  );
});
