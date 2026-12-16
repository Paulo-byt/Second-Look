import { beforeEach, describe, expect, it } from "vitest";
import { maxDuration, POST } from "@/app/api/check/route";
import { BUDGETS } from "@/lib/agent";
import { EXAMPLES } from "@/lib/check/examples";
import { MAX_IMAGE_BYTES, MAX_TEXT_CHARS } from "@/lib/check/limits";
import { resetWebLimiter } from "@/lib/check/rate";
import { CHECK_LIMIT } from "@/lib/rate-limit";
import { VERDICTS, type CheckEvent, type CheckResponse } from "@/lib/check/types";
import { isToolResult } from "@/lib/tools/types";

const URL = "http://localhost/api/check";

const json = (body: unknown) =>
  new Request(URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const multipart = (fields: Record<string, string | File>) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  return new Request(URL, { method: "POST", body: form });
};

const png = (bytes: number) => new File([new Uint8Array(bytes)], "shot.png", { type: "image/png" });

async function expectError(req: Request, status: number) {
  const res = await POST(req);
  expect(res.status).toBe(status);
  const body = await res.json();
  expect(typeof body.error).toBe("string");
  expect(body.error.length).toBeGreaterThan(0);
  expect(res.headers.get("cache-control")).toBe("no-store");
}

/** Reads the whole NDJSON stream into events. */
async function events(res: Response): Promise<CheckEvent[]> {
  const text = await res.text();
  expect(text.endsWith("\n")).toBe(true);
  return text
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as CheckEvent);
}

beforeEach(() => resetWebLimiter());

const resultOf = (evs: CheckEvent[]): CheckResponse => {
  const last = evs.at(-1)!;
  expect(last.type).toBe("result");
  return (last as Extract<CheckEvent, { type: "result" }>).result;
};

describe("POST /api/check: streamed check (AI and network off in tests)", () => {
  it("streams NDJSON events in order and ends with the full result", async () => {
    const res = await POST(json({ text: "  Your parcel is on hold, pay $1.99 at parcel-fee.example/pay  " }));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/^application\/x-ndjson/);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const evs = await events(res);
    const types = evs.map((e) => (e.type === "stage" ? `stage:${e.stage}` : e.type));
    expect(types[0]).toBe("stage:reading");
    expect(types[1]).toBe("reading");
    expect(types).toContain("plan");
    expect(types.indexOf("plan")).toBeLessThan(types.indexOf("check"));
    expect(types.indexOf("verdict")).toBeGreaterThan(types.lastIndexOf("check"));
    expect(types.at(-1)).toBe("result");

    const body = resultOf(evs);
    // The AI is off: a quick check still gives a verdict backed by evidence, never an error.
    expect(body.aiStatus).toBe("busy");
    expect(body.mode).toBe("quick");
    expect(VERDICTS).toContain(body.verdict);
    // The reserved .example name is a red fact without any network.
    expect(body.verdict).toBe("likely_scam");
    expect(body.evidence[0]).toMatchObject({ name: "Domain registration", kind: "fact", status: "red" });
    expect(body.evidence.every(isToolResult)).toBe(true);
    expect(body.explanation.source).toBe("template");
    expect(body.whatToDo.length).toBeGreaterThan(0);
    expect(body.trace.every((t) => t.always)).toBe(true);
    expect(body.stats.geminiCalls).toBe(0);

    expect(body.message).toEqual({ text: "Your parcel is on hold, pay $1.99 at parcel-fee.example/pay", source: "text" });
    expect(body.claims.links.map((l) => l.host)).toEqual(["parcel-fee.example"]);
    expect(body.claims.amounts).toEqual([{ raw: "$1.99", currency: "USD", value: 1.99, source: "regex" }]);
    expect(JSON.stringify(body).replace(/Safe Browsing/g, "")).not.toMatch(/\bsafe\b|legit|genuine/i);
  });

  it("accepts multipart with text only", async () => {
    const res = await POST(multipart({ text: "hello" }));
    expect(res.status).toBe(200);
    expect(resultOf(await events(res)).verdict).toBe("no_scam_signs");
  });

  it("accepts multipart with a small image and no text", async () => {
    const res = await POST(multipart({ image: png(1024) }));
    expect(res.status).toBe(200);
    expect(resultOf(await events(res)).message.source).toBe("screenshot");
  });

  it("accepts an image of exactly 4 MB", async () => {
    expect((await POST(multipart({ image: png(MAX_IMAGE_BYTES) }))).status).toBe(200);
  });

  it("accepts text at the length limit", async () => {
    expect((await POST(json({ text: "a".repeat(MAX_TEXT_CHARS) }))).status).toBe(200);
  });

  it("sets maxDuration within the Vercel Hobby limit and above the check's own cap", () => {
    expect(maxDuration).toBeGreaterThan(BUDGETS.totalMs / 1000);
    expect(maxDuration).toBeLessThanOrEqual(300);
  });
});

describe("POST /api/check: validation", () => {
  it("rejects invalid JSON", () => expectError(json("{not json"), 400));
  it("rejects a JSON body that isn't an object", () => expectError(json([1, 2]), 400));
  it("rejects a missing message", () => expectError(json({}), 400));
  it("rejects a whitespace-only message", () => expectError(json({ text: "   \n " }), 400));
  it("rejects non-string text", () => expectError(json({ text: 42 }), 400));
  it("rejects text over the limit", () => expectError(json({ text: "a".repeat(MAX_TEXT_CHARS + 1) }), 413));
  it("rejects an empty multipart form", () => expectError(multipart({ text: "" }), 400));
  it("rejects an image over 4 MB with a friendly message", async () => {
    const res = await POST(multipart({ image: png(MAX_IMAGE_BYTES + 1) }));
    expect(res.status).toBe(413);
    expect((await res.json()).error).toMatch(/over 4 MB.*paste the text/i);
  });
  it("keeps the server limit under Vercel Hobby's 4.5 MB body cap", () => {
    expect(MAX_IMAGE_BYTES).toBeLessThan(4.5 * 1024 * 1024);
  });
  it("rejects a non-image upload", () =>
    expectError(multipart({ image: new File(["%PDF"], "doc.pdf", { type: "application/pdf" }) }), 415));
  it("rejects `image` sent as a string", () => expectError(multipart({ image: "data:image/png;base64,AAAA" }), 400));
  it("rejects unsupported content types", () =>
    expectError(new Request(URL, { method: "POST", headers: { "Content-Type": "text/plain" }, body: "hi" }), 415));
  it("rejects a declared body far over the limit before reading it", () =>
    expectError(
      new Request(URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Content-Length": String(50 * 1024 * 1024) },
        body: "{}",
      }),
      413,
    ));
});

describe("POST /api/check: per-person limit", () => {
  const from = (ip: string, body: unknown) =>
    new Request(URL, { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": `${ip}, 10.0.0.1` }, body: JSON.stringify(body) });

  it(`allows ${CHECK_LIMIT.limit} live checks per person per window, then a friendly 429`, async () => {
    for (let i = 0; i < CHECK_LIMIT.limit; i++) {
      const res = await POST(from("203.0.113.7", { text: `Message number ${i}` }));
      expect(res.status).toBe(200);
      await res.text();
    }
    const res = await POST(from("203.0.113.7", { text: "One more" }));
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    const body = await res.json();
    expect(body).toMatchObject({ code: "rate_limited" });
    expect(body.error).toMatch(/You can check another in \d+ minutes?\./);
    expect(body.retryAfterSec).toBeGreaterThan(0);

    // Someone else isn't affected.
    const other = await POST(from("198.51.100.2", { text: "Hello" }));
    expect(other.status).toBe(200);
    await other.text();
  });

  it("doesn't count the stored example chips", async () => {
    for (let i = 0; i < CHECK_LIMIT.limit; i++) await (await POST(from("203.0.113.8", { text: `Message ${i}` }))).text();
    const chip = await POST(from("203.0.113.8", { text: EXAMPLES[0].text }));
    expect(chip.status).toBe(200);
    expect(resultOf(await events(chip)).checkedAt).toBeTruthy();
  });
});
