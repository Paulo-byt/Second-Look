import { describe, expect, it } from "vitest";
import { SAMPLE_MESSAGE, SPECIMEN } from "@/lib/check/specimen";
import { TOOL_METAS } from "@/lib/tools/metas";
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

describe("tool list", () => {
  it("has eight tools with unique ids and names", () => {
    expect(TOOL_METAS).toHaveLength(8);
    expect(new Set(TOOL_METAS.map((m) => m.id)).size).toBe(8);
    expect(new Set(TOOL_METAS.map((m) => m.name)).size).toBe(8);
  });

  it("labels warning patterns as patterns, never as facts", () => {
    expect(TOOL_METAS.find((m) => m.id === "warning-patterns")?.kind).toBe("pattern");
  });

  it("keeps checkedAt when it is a date, and rejects one that isn't", () => {
    expect(toolResult({ ...valid, checkedAt: "2026-12-15T22:40:11Z" }).checkedAt).toBe("2026-12-15T22:40:11Z");
    expect(isToolResult({ ...valid, checkedAt: "yesterday" })).toBe(false);
  });
});

describe("styleguide specimen", () => {
  it("uses only valid ToolResults, both kinds", () => {
    expect(SPECIMEN.evidence.every(isToolResult)).toBe(true);
    const kinds = new Set(SPECIMEN.evidence.map((e) => e.kind));
    expect(kinds).toEqual(new Set(["fact", "pattern"]));
  });

  it("highlights only exact quotes from the sample message", () => {
    for (const h of SPECIMEN.highlights) expect(SAMPLE_MESSAGE).toContain(h.quote);
  });

  it("only links to reserved .example domains, which can never exist", () => {
    const hosts = [...SAMPLE_MESSAGE.matchAll(/https?:\/\/([^/\s]+)/g)].map((m) => m[1]);
    expect(hosts.length).toBeGreaterThan(0);
    for (const host of hosts) expect(host.endsWith(".example")).toBe(true);
  });

  it("never calls anything safe or definitely real", () => {
    const text = JSON.stringify(SPECIMEN).replace(/Safe Browsing/g, "");
    expect(text).not.toMatch(/\bsafe\b/i);
    expect(text).not.toMatch(/definitely real/i);
  });
});
