import { Fragment } from "react";
import { segmentText, type Mark } from "@/lib/marks";
import { cx } from "@/lib/cx";

const toneClass = {
  red: "bg-red-tint decoration-red",
  amber: "bg-amber-tint decoration-amber",
} as const;

/** Renders a message with suspicious spans highlighted (tint + coloured underline). */
export function MarkedText({ text, marks, className }: { text: string; marks: readonly Mark[]; className?: string }) {
  const segments = segmentText(text, marks);
  return (
    <p className={cx("whitespace-pre-wrap text-lg leading-[1.75] text-text-2 wrap-break-word", className)}>
      {segments.map((seg, i) =>
        seg.mark ? (
          <mark
            key={i}
            title={seg.mark.label}
            className={cx(
              "px-0.5 text-text underline decoration-2 underline-offset-[5px] box-decoration-clone wrap-anywhere",
              toneClass[seg.mark.tone],
            )}
          >
            {seg.text}
            {seg.mark.label && <span className="sr-only"> ({seg.mark.label})</span>}
          </mark>
        ) : (
          <Fragment key={i}>{seg.text}</Fragment>
        ),
      )}
    </p>
  );
}
