import { describe, expect, it } from "vitest";
import { segmentText } from "@/lib/marks";

describe("segmentText", () => {
  it("returns the whole text when there are no marks", () => {
    expect(segmentText("hello", [])).toEqual([{ text: "hello" }]);
  });

  it("marks every occurrence and keeps the text intact", () => {
    const segs = segmentText("pay now, pay now", [{ quote: "pay now", tone: "red" }]);
    expect(segs.map((s) => s.text).join("")).toBe("pay now, pay now");
    expect(segs.filter((s) => s.mark)).toHaveLength(2);
  });

  it("ignores quotes that aren't in the text", () => {
    expect(segmentText("hello", [{ quote: "bye", tone: "amber" }])).toEqual([{ text: "hello" }]);
  });

  it("keeps the earliest, then longest, of overlapping marks", () => {
    const segs = segmentText("final notice now", [
      { quote: "notice", tone: "amber" },
      { quote: "final notice", tone: "red" },
    ]);
    expect(segs[0]).toMatchObject({ text: "final notice", mark: { tone: "red" } });
    expect(segs.map((s) => s.text).join("")).toBe("final notice now");
  });
});
