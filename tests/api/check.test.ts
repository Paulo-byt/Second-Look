import { describe, expect, it } from "vitest";
import { POST } from "@/app/api/check/route";
import { MAX_IMAGE_BYTES, MAX_TEXT_CHARS } from "@/lib/check/limits";
import { VERDICTS } from "@/lib/check/types";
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

describe("POST /api/check: valid input", () => {
  it("returns the final response shape for JSON text", async () => {
    const res = await POST(json({ text: "Your parcel is on hold, pay $1.99" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();

    expect(VERDICTS).toContain(body.verdict);
    expect(typeof body.summary).toBe("string");
    expect(typeof body.language).toBe("string");
    expect(Array.isArray(body.whatToDo)).toBe(true);
    expect(body.whatToDo.length).toBeGreaterThan(0);
    expect(body.whatToDo.every((s: unknown) => typeof s === "string")).toBe(true);
    expect(body.evidence.length).toBeGreaterThan(0);
    expect(body.evidence.every(isToolResult)).toBe(true);
    expect(body.mock).toBe(true);
  });

  it("accepts multipart with text only", async () => {
    expect((await POST(multipart({ text: "hello" }))).status).toBe(200);
  });

  it("accepts multipart with a small image and no text", async () => {
    expect((await POST(multipart({ image: png(1024) }))).status).toBe(200);
  });

  it("accepts an image of exactly 5 MB", async () => {
    expect((await POST(multipart({ image: png(MAX_IMAGE_BYTES) }))).status).toBe(200);
  });

  it("accepts text at the length limit", async () => {
    expect((await POST(json({ text: "a".repeat(MAX_TEXT_CHARS) }))).status).toBe(200);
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
  it("rejects an image over 5 MB", () => expectError(multipart({ image: png(MAX_IMAGE_BYTES + 1) }), 413));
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
