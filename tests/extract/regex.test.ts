import { describe, expect, it } from "vitest";
import { normalizeMessage } from "@/lib/extract/normalize";
import { deobfuscateLink, findAmounts, findEmails, findLinks, findPhones, inferRegion, regexPrepass } from "@/lib/extract/regex";

const hosts = (t: string) => findLinks(t).map((l) => l.host);

describe("links", () => {
  it("finds plain URLs and bare domains, trimming trailing punctuation", () => {
    const links = findLinks("Pay here: https://swiftparcel-redelivery.example/ng/track?ref=SPN4471. Or visit www.zenara-help.example!");
    expect(links.map((l) => l.raw)).toEqual([
      "https://swiftparcel-redelivery.example/ng/track?ref=SPN4471",
      "www.zenara-help.example",
    ]);
    expect(links[0].host).toBe("swiftparcel-redelivery.example");
    expect(links[1].host).toBe("zenara-help.example");
    expect(links.every((l) => !l.obfuscated)).toBe(true);
  });

  it.each([
    ["dhl[.]com", "dhl.com"],
    ["dhl(.)com/track", "dhl.com"],
    ["dhl{.}com", "dhl.com"],
    ["dhl[dot]com", "dhl.com"],
    ["dhl dot com", "dhl.com"],
    ["dhl . com", "dhl.com"],
    ["hxxps://bvn-update[.]example/verify", "bvn-update.example"],
    ["hxxp[:]//login.bank-verify.example", "login.bank-verify.example"],
  ])("de-obfuscates %s", (raw, host) => {
    const [link] = findLinks(`Go to ${raw} now`);
    expect(link?.host).toBe(host);
    expect(link?.obfuscated).toBe(true);
    expect(`Go to ${raw} now`).toContain(link.raw);
  });

  it("keeps the scheme when de-obfuscating", () => {
    expect(deobfuscateLink("hxxps://a[.]example/x")).toBe("https://a.example/x");
  });

  it("doesn't mistake sentences, abbreviations, amounts or dates for links", () => {
    expect(hosts("Your account is blocked.Click the button. e.g. i.e. Mr. Smith paid 45.00 on 11.12.2026")).toEqual([]);
  });

  it("finds IP-address links only with a scheme", () => {
    expect(hosts("login at http://192.168.10.5/secure now")).toEqual(["192.168.10.5"]);
    expect(hosts("version 1.2.3.4 released")).toEqual([]);
  });

  it("doesn't treat an email's domain as a link", () => {
    const r = regexPrepass("Email hr@brightpath-jobs.example or visit brightpath-jobs.example/apply");
    expect(r.emails.map((e) => e.address)).toEqual(["hr@brightpath-jobs.example"]);
    expect(r.links.map((l) => l.raw)).toEqual(["brightpath-jobs.example/apply"]);
  });

  it("finds look-alike domains with non-Latin letters", () => {
    expect(hosts("Visit pаypal.example/login")).toEqual(["pаypal.example"]); // Cyrillic а
  });
});

describe("emails", () => {
  it("finds plain and [at]-obfuscated addresses", () => {
    expect(findEmails("Write to support@zenara.example or claims [at] nova-airdrop[.]example").map((e) => e.address)).toEqual([
      "support@zenara.example",
      "claims@nova-airdrop.example",
    ]);
  });
});

describe("phone numbers", () => {
  it("infers the region from the text and falls back to NG", () => {
    expect(inferRegion("Send ₦5,000 now")).toBe("NG");
    expect(inferRegion("Pay £20 today")).toBe("GB");
    expect(inferRegion("hello there")).toBe("NG");
  });

  it("parses local and international numbers to E.164", () => {
    const phones = findPhones("Call 0803 000 0001 or WhatsApp +44 7700 900123", "NG");
    expect(phones.map((p) => p.e164)).toEqual(["+2348030000001", "+447700900123"]);
    expect(phones[0].valid).toBe(true);
    // +44 7700 900xxx is Ofcom's range reserved for fiction: possible, but never assigned.
    expect(phones[1].valid).toBe(false);
  });

  it("keeps plausible numbers it can't validate, without an E.164", () => {
    const phones = findPhones("Call 0123 456 7890 today", "NG");
    expect(phones).toHaveLength(1);
    expect(phones[0]).toMatchObject({ raw: "0123 456 7890", valid: false });
  });

  it("ignores amounts, dates and short codes", () => {
    expect(findPhones("NGN45,000.00 on 11-12-2026, dial *737#", "NG")).toEqual([]);
  });
});

describe("amounts", () => {
  const amounts = (t: string) => findAmounts(t).map((a) => [a.raw, a.currency, a.value]);

  it.each([
    ["fee of ₦850 now", [["₦850", "NGN", 850]]],
    ["Amt:NGN45,000.00 CR", [["NGN45,000.00", "NGN", 45000]]],
    ["pay N5,000 today", [["N5,000", "NGN", 5000]]],
    ["send 45k sharp", [["45k", null, 45000]]],
    ["worth $2,500 in tokens", [["$2,500", "USD", 2500]]],
    ["€1.5m prize", [["€1.5m", "EUR", 1500000]]],
    ["just £20", [["£20", "GBP", 20]]],
    ["5000 naira only", [["5000 naira", "NGN", 5000]]],
    ["$300/day", [["$300", "USD", 300]]],
  ])("parses %s", (text, expected) => {
    expect(amounts(text)).toEqual(expected);
  });

  it("doesn't count times, percentages or plain numbers", () => {
    expect(amounts("at 10:42, 50% off, room 12, 24hrs")).toEqual([]);
  });
});

describe("normalizeMessage", () => {
  it("removes zero-width characters and folds full-width letters", () => {
    expect(normalizeMessage("  ｈｔｔｐｓ://bank​-verify.example\r\n ")).toBe("https://bank-verify.example");
  });
});
