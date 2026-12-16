import { beforeEach, describe, expect, it } from "vitest";
import { BOOTSTRAP_URL, humanAge, resetBootstrap, run } from "@/lib/tools/domainAge";
import { NetError } from "@/lib/net/http";
import { fakeHttp, json, testDeps } from "./helpers";

const BOOTSTRAP = json({ services: [[["com", "net"], ["https://rdap.verisign.example/com/v1/"]], [["top"], ["https://rdap.nic.top.example/"]]] });
const registered = (date: string) =>
  json({
    events: [{ eventAction: "registration", eventDate: date }],
    entities: [{ roles: ["registrar"], vcardArray: ["vcard", [["fn", {}, "text", "Example Registrar"]]] }],
  });

beforeEach(() => resetBootstrap());

describe("domain age (RDAP)", () => {
  it.each([
    ["2026-12-10T08:00:00Z", "red", "6 days ago"],
    ["2026-09-01T08:00:00Z", "amber", "3 months ago"],
    ["2019-03-01T08:00:00Z", "unknown", "7 years ago"], // old is neutral, never green
  ])("registered %s is %s", async (date, status, age) => {
    const http = fakeHttp({ [BOOTSTRAP_URL]: BOOTSTRAP, "https://rdap.nic.top.example/domain/dhl-delivery.top": registered(date) });
    const [r] = await run({ host: "www.dhl-delivery.top" }, testDeps({ http }));
    expect(r).toMatchObject({ kind: "fact", status, source: "RDAP · rdap.nic.top.example" });
    expect(r.finding).toContain(`dhl-delivery.top was registered ${age}`);
    expect(r.evidence).toContain("registrar: Example Registrar");
  });

  it("says a domain doesn't exist only when RDAP says not found AND DNS has no records", async () => {
    const http = fakeHttp({ [BOOTSTRAP_URL]: BOOTSTRAP, "https://rdap.verisign.example/com/v1/domain/nope-xyz.com": json({}, 404) });
    const [gone] = await run({ host: "nope-xyz.com" }, testDeps({ http, dns: async () => false }));
    expect(gone).toMatchObject({ status: "red" });
    expect(gone.finding).toBe("nope-xyz.com doesn't exist: the registry has no record of it and it has no DNS records.");

    resetBootstrap();
    const [hasDns] = await run({ host: "nope-xyz.com" }, testDeps({ http, dns: async () => true }));
    expect(hasDns.status).toBe("unknown");
    resetBootstrap();
    const [noAnswer] = await run({ host: "nope-xyz.com" }, testDeps({ http, dns: async () => null }));
    expect(noAnswer.status).toBe("unknown");
  });

  it.each(["shop.com.ng", "example.ng"])("is unknown, never red, for a TLD without RDAP (%s)", async (host) => {
    const http = fakeHttp({ [BOOTSTRAP_URL]: BOOTSTRAP });
    const [r] = await run({ host }, testDeps({ http }));
    expect(r.status).toBe("unknown");
    expect(r.finding).toMatch(/registry doesn't offer RDAP lookups/);
  });

  it("calls a reserved .example name impossible, without any network", async () => {
    const http = fakeHttp({});
    const [r] = await run({ host: "parcel-fee.example" }, testDeps({ http }));
    expect(r).toMatchObject({ status: "red", source: "IANA special-use domain names" });
    expect(http.calls).toHaveLength(0);
  });

  it("flags free hosting without claiming an age", async () => {
    const [r] = await run({ host: "dhl-parcel-test.firebaseapp.com" }, testDeps());
    expect(r).toMatchObject({ status: "amber" });
    expect(r.finding).toMatch(/firebaseapp\.com, a free hosting service/);
  });

  it("is unknown when the registry fails", async () => {
    const http = fakeHttp({ [BOOTSTRAP_URL]: BOOTSTRAP, "https://rdap.verisign.example/com/v1/domain/x.com": new NetError("timeout", "slow") });
    const [r] = await run({ host: "x.com" }, testDeps({ http }));
    expect(r).toMatchObject({ status: "unknown" });
    expect(r.finding).toMatch(/^Couldn't check domain age right now/);
    const [boot] = await run({ host: "y.com" }, testDeps({ http: fakeHttp({}) }));
    expect(boot.status).toBe("unknown");
  });

  it("reads human ages", () => {
    expect(humanAge(0)).toBe("today");
    expect(humanAge(1)).toBe("1 day ago");
    expect(humanAge(45)).toBe("45 days ago");
    expect(humanAge(400)).toBe("13 months ago");
  });
});
