/** red/amber: highlights from the reading. focus: words an evidence row is about, shown on request. */
export type MarkTone = "red" | "amber" | "focus";

export interface Mark {
  /** Exact substring of the text to mark. */
  quote: string;
  tone: MarkTone;
  /** Short reason, read out to screen readers. */
  label?: string;
  /** Evidence row ids this phrase links to (tap the phrase to jump to them). */
  evidenceIds?: string[];
  /** The phrase you jumped to from an evidence row. */
  active?: boolean;
  /**
   * false while the check streams and no evidence about this phrase has arrived yet: the phrase
   * is shown plain, then lights up in its colour (lib/check/choreo.ts). Default true.
   */
  lit?: boolean;
  /** Play the short light-up pulse (only while the check streams in). */
  pulse?: boolean;
}

export type Segment = { text: string; mark?: Mark };

/**
 * Splits `text` into plain and marked segments. Every occurrence of each quote
 * is marked; overlaps keep the earliest, then longest, match. Quotes that don't
 * occur in the text are ignored, so a mark can never invent text.
 */
export function segmentText(text: string, marks: readonly Mark[]): Segment[] {
  const ranges: Array<{ start: number; end: number; mark: Mark }> = [];
  for (const mark of marks) {
    if (!mark.quote) continue;
    let from = 0;
    for (;;) {
      const start = text.indexOf(mark.quote, from);
      if (start === -1) break;
      ranges.push({ start, end: start + mark.quote.length, mark });
      from = start + mark.quote.length;
    }
  }
  ranges.sort((a, b) => a.start - b.start || b.end - a.end);

  const segments: Segment[] = [];
  let cursor = 0;
  for (const r of ranges) {
    if (r.start < cursor) continue; // overlaps an earlier mark
    if (r.start > cursor) segments.push({ text: text.slice(cursor, r.start) });
    segments.push({ text: text.slice(r.start, r.end), mark: r.mark });
    cursor = r.end;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor) });
  return segments;
}
