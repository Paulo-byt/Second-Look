import { beforeEach, describe, expect, it } from "vitest";
import { findOfficialByName, isBrandName, isOfficialFor, OFFICIAL_SITES, officialOwnerOf } from "@/lib/official/registry";
import { clearWikidataCache } from "@/lib/official/wikidata";
import { editDistance, findTrick, run as lookalike, skeleton } from "@/lib/tools/lookalikeDomain";
import { run as officialSite } from "@/lib/tools/officialSite";
import { fakeHttp, json, testDeps } from "./helpers";

const host = (url: string) => new URL(url).hostname;
const check = (url: string, claimedBrand: string | null = null) => lookalike({ url, host: host(url), claimedBrand });

describe("official sites list", () => {
  it("has every brand the brief asks for, each with a source and a date", () => {
    const names = OFFICIAL_SITES.map((s) => s.name);
    for (const n of ["Access Bank", "GTBank", "Zenith Bank", "First Bank", "UBA", "OPay", "Moniepoint", "Kuda", "PalmPay", "DHL", "FedEx", "UPS", "GIG Logistics", "NIPOST", "MTN", "Airtel", "Glo", "CBN", "NIMC", "PayPal", "Amazon", "Apple", "Microsoft", "Google", "Netflix", "WhatsApp", "Meta", "Binance", "Coinbase"])
      expect(names).toContain(n);
    for (const s of OFFICIAL_SITES) {
      expect(s.domains.length).toBeGreaterThan(0);
      expect(s.wikidata.length).toBeGreaterThan(0);
      expect(s.checkedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("finds a brand by the name a message uses", () => {
    expect(findOfficialByName("DHL Express")?.name).toBe("DHL");
    expect(findOfficialByName("GTBank Plc")?.name).toBe("GTBank");
    expect(findOfficialByName("Guaranty Trust Bank")?.name).toBe("GTBank");
    expect(findOfficialByName("Zenara Bank")).toBeNull();
    expect(findOfficialByName("my access card")).toBeNull();
  });

  it("matches official domains and their subdomains only", () => {
    expect(officialOwnerOf("www.dhl.com")?.name).toBe("DHL");
    expect(isOfficialFor("mydhl.express.dhl.com", ["dhl.com"])).toBe(true);
    expect(isOfficialFor("dhl.com.track-x.top", ["dhl.com"])).toBe(false);
    expect(isOfficialFor("notdhl.com", ["dhl.com"])).toBe(false);
  });
});

describe("look-alike domains", () => {
  it.each([
    ["http://dhI.com/track", "red", /imitates dhl\.com/], // capital I for l: URLs lower-case it to "dhi"
    ["http://dhl-delivery.top/pay", "red", /hyphen|DHL/],
    ["http://dhl.com.track-x.top/", "red", /dhl\.com/],
    ["http://xn--pypal-4ve.com/", "red", /imitates paypal\.com/],
    ["http://paypall.com/", "red", /one letter away from paypal\.com/],
    ["http://www.paypal-support-desk.example/", "red", /PayPal/],
    ["http://de-paypal-secure.example/", "red", /PayPal/],
  ])("%s is flagged %s", (url, status, finding) => {
    const [r] = check(url);
    expect(r).toMatchObject({ kind: "fact", status, name: "Look-alike domain" });
    expect(r.finding).toMatch(finding);
  });

  it("names the trick", () => {
    expect(findTrick("xn--pypal-4ve.com")?.finding).toMatch(/Cyrillic|look-alike|letters/i);
    expect(findTrick("dhl.com.track-x.top")?.finding).toMatch(/track-x\.top/);
  });

  it("says nothing about the brand's own domains", () => {
    expect(check("https://www.dhl.com/")).toEqual([]);
    expect(check("https://www.paypal.com/signin")).toEqual([]);
  });

  it("counts a short brand name glued into a domain only when the message claims that brand", () => {
    expect(check("https://mydhlparcel.example/")[0].status).toBe("unknown");
    const [claimed] = check("https://mydhlparcel.example/", "DHL");
    expect(claimed.status).toBe("amber");
    expect(claimed.finding).toBe('mydhlparcel.example contains the brand name "dhl", but it isn\'t DHL\'s domain (dhl.com).');
  });

  it("is neutral, not green, for an unrelated domain", () => {
    const [r] = check("https://mybet9ja.com/");
    expect(r.status).toBe("unknown");
    expect(r.finding).toBe("mybet9ja.com doesn't imitate any brand we check against.");
  });

  it("only warns for brand names that are ordinary words, unless that brand is claimed", () => {
    const [plain] = check("https://apple-pie-recipes.example/");
    expect(plain.status).not.toBe("red");
    const [claimed] = check("https://apple-pie-recipes.example/", "Apple");
    expect(claimed.status).toBe("red");
  });

  it("maps confusable characters", () => {
    expect(skeleton("paypa1")).toBe("paypal");
    expect(skeleton("rnicrosoft")).toBe(skeleton("microsoft"));
    expect(skeleton("g00gle")).toBe(skeleton("google"));
    expect(skeleton("аpple")).toBe(skeleton("apple")); // Cyrillic а
    expect(editDistance("paypal", "paypall")).toBe(1);
    expect(editDistance("amazon", "amzaon")).toBe(1);
  });
});

describe("official website check", () => {
  beforeEach(() => clearWikidataCache());
  const sender = (name: string, type = "courier" as const) => ({ name, type });

  it("is a green fact when the link is on the official site", async () => {
    const [r] = await officialSite({ sender: sender("DHL Express"), links: [{ url: "https://www.dhl.com/ng-en", host: "www.dhl.com", finalHost: "www.dhl.com" }], emailDomains: [] }, testDeps());
    expect(r).toMatchObject({ kind: "fact", status: "green" });
    expect(r.finding).toBe("This link goes to www.dhl.com, DHL's official website.");
    expect(r.source).toMatch(/Wikidata Q489815/);
  });

  it("is a red fact naming the official site when the link is elsewhere", async () => {
    const [r] = await officialSite({ sender: sender("DHL"), links: [{ url: "https://dhl-fee.top/", host: "dhl-fee.top", finalHost: null }], emailDomains: [] }, testDeps());
    expect(r).toMatchObject({ status: "red" });
    expect(r.finding).toBe("DHL's official website is dhl.com. This link goes to dhl-fee.top, which is not DHL's.");
  });

  it("catches a link that starts official and ends elsewhere", async () => {
    const [r] = await officialSite({ sender: sender("DHL"), links: [{ url: "https://www.dhl.com/r", host: "www.dhl.com", finalHost: "evil.example" }], emailDomains: [] }, testDeps());
    expect(r.status).toBe("red");
    expect(r.finding).toMatch(/starts on DHL's site but ends at evil\.example/);
  });

  it("asks Wikidata (P856) for brands not on the list", async () => {
    const search = json({ search: [{ id: "Q21485092", label: "Bet9ja", match: { type: "label", text: "Bet9ja" } }] });
    const entities = json({
      entities: {
        Q21485092: {
          labels: { en: { value: "Bet9ja" } },
          claims: {
            P856: [
              { rank: "normal", mainsnak: { datavalue: { value: "http://mybet9ja.com" } } },
              { rank: "deprecated", mainsnak: { datavalue: { value: "http://old-bet.example" } } },
            ],
          },
        },
      },
    });
    const base = fakeHttp({});
    const http = Object.assign(async (req: Parameters<typeof base>[0]) => {
      base.calls.push(req);
      const action = new URL(req.url).searchParams.get("action");
      return action === "wbsearchentities" ? search : entities;
    }, { calls: base.calls });
    const [r] = await officialSite({ sender: { name: "Bet9ja", type: "other" }, links: [{ url: "http://mybet9ja.com", host: "mybet9ja.com", finalHost: "mybet9ja.com" }], emailDomains: [] }, testDeps({ http }));
    expect(r).toMatchObject({ status: "green", source: "Wikidata Q21485092 (official website, P856)" });
  });

  it("never looks up a short code or a number as if it were a brand", async () => {
    const http = fakeHttp({});
    const rows = await officialSite({ sender: { name: "20232", type: "bank" }, links: [{ url: "https://x.example/", host: "x.example", finalHost: null }], emailDomains: [] }, testDeps({ http }));
    expect(rows).toEqual([]);
    expect(http.calls).toHaveLength(0);
    expect(["20232", "+44 7700 900123", "*123#", "VN-20232", "", null].map(isBrandName)).toEqual([false, false, false, false, false, false]);
    expect(["DHL", "MTN Nigeria", "Bet9ja", "7-Eleven", "3M Company"].map(isBrandName)).toEqual([true, true, true, true, true]);
  });

  it("says so, and never guesses, when the official site can't be confirmed", async () => {
    const [r] = await officialSite({ sender: { name: "Zenara Bank", type: "bank" }, links: [{ url: "https://zenara.example/", host: "zenara.example", finalHost: null }], emailDomains: [] }, testDeps());
    expect(r.status).toBe("unknown");
    expect(r.finding).toMatch(/couldn't (confirm|look up) Zenara Bank's official website/i);
  });

  it("checks email domains too", async () => {
    const rows = await officialSite({ sender: { name: "PayPal", type: "other" }, links: [], emailDomains: ["paypal.com", "paypal-support.example"] }, testDeps());
    expect(rows.map((r) => r.status)).toEqual(["green", "amber"]);
  });
});
