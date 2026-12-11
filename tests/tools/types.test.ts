import { describe, expect, it } from "vitest";
import { MOCK_CHECK_RESPONSE, SAMPLE_MESSAGE } from "@/lib/check/mock";
import { tools } from "@/lib/tools";
import { isToolResult, toolResult, TOOL_KINDS, TOOL_STATUSES, type ToolResult } from "@/lib/tools/types";

const valid: ToolResult = {
  name: "Domain registration",
  kind: "fact",
  status: "red",
  finding: "Registered 3 days ago.",
  evidence: "created 2026-12-08",
  source: "RDAP registry lookup",
};

describe("ToolResult contract", () => {
  it("accepts every kind and status combination", () => {
    for (const kind of TOOL_KINDS)
      for (const status of TOOL_STATUSES) expect(isToolResult({ ...valid, kind, status })).toBe(true);
  });

  it("allows empty evidence (nothing found is never invented)", () => {
    expect(isToolResult({ ...valid, status: "unknown", evidence: "" })).toBe(true);
  });

  it.each([
    ["null", null],
    ["a string", "red"],
    ["unknown kind", { ...valid, kind: "guess" }],
    ["unknown status", { ...valid, status: "safe" }],
    ["empty name", { ...valid, name: " " }],
    ["empty finding", { ...valid, finding: "" }],
    ["empty source", { ...valid, source: "" }],
    ["missing evidence", { ...valid, evidence: undefined }],
    ["numeric evidence", { ...valid, evidence: 3 }],
  ])("rejects %s", (_label, value) => {
    expect(isToolResult(value)).toBe(false);
  });

  it("toolResult() throws on invalid input and strips extra fields", () => {
    expect(() => toolResult({ ...valid, status: "safe" as never })).toThrow(TypeError);
    const out = toolResult({ ...valid, extra: "x" } as ToolResult);
    expect(Object.keys(out).sort()).toEqual(["evidence", "finding", "kind", "name", "source", "status"]);
  });
});

describe("tool stubs", () => {
  it.each(Object.entries(tools))("%s returns a valid, honest 'unknown' result", async (_id, tool) => {
    const result = await tool.run({} as never);
    expect(isToolResult(result)).toBe(true);
    expect(result.status).toBe("unknown");
    expect(result.evidence).toBe("");
    expect(result.kind).toBe(tool.meta.kind);
  });

  it("has unique tool ids", () => {
    const ids = Object.values(tools).map((t) => t.meta.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("Phase 0 sample case", () => {
  it("uses only valid ToolResults, both kinds", () => {
    expect(MOCK_CHECK_RESPONSE.evidence.every(isToolResult)).toBe(true);
    const kinds = new Set(MOCK_CHECK_RESPONSE.evidence.map((e) => e.kind));
    expect(kinds).toEqual(new Set(["fact", "pattern"]));
  });

  it("highlights only exact quotes from the sample message", () => {
    for (const h of MOCK_CHECK_RESPONSE.highlights) expect(SAMPLE_MESSAGE).toContain(h.quote);
  });

  it("only links to reserved .example domains, which can never exist", () => {
    const hosts = [...SAMPLE_MESSAGE.matchAll(/https?:\/\/([^/\s]+)/g)].map((m) => m[1]);
    expect(hosts.length).toBeGreaterThan(0);
    for (const host of hosts) expect(host.endsWith(".example")).toBe(true);
  });

  it("never calls anything safe or definitely real", () => {
    const text = JSON.stringify(MOCK_CHECK_RESPONSE).replace(/Safe Browsing/g, "");
    expect(text).not.toMatch(/\bsafe\b/i);
    expect(text).not.toMatch(/definitely real/i);
  });
});
