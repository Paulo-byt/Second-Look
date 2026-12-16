import { Fragment } from "react";
import { segmentText, type Mark } from "@/lib/marks";
import { cx } from "@/lib/cx";

const toneClass = {
  red: "bg-red-tint decoration-red [--pulse:var(--color-red-edge)]",
  amber: "bg-amber-tint decoration-amber [--pulse:var(--color-amber-edge)]",
  focus: "bg-raised decoration-muted",
} as const;

/** Not lit yet: plain text, same box, so lighting up never moves anything. */
const unlit = "bg-transparent decoration-transparent text-text-2";

const markBase =
  "px-0.5 text-text underline decoration-2 underline-offset-[5px] box-decoration-clone wrap-anywhere transition-[background-color,text-decoration-color,color] duration-200 ease-out-soft";

/**
 * Renders a message with suspicious spans highlighted (tint + coloured underline).
 * With `onSelect`, a phrase that has evidence rows becomes a button: tap it to jump to them.
 */
export function MarkedText({
  text,
  marks,
  className,
  onSelect,
}: {
  text: string;
  marks: readonly Mark[];
  className?: string;
  onSelect?: (mark: Mark) => void;
}) {
  const segments = segmentText(text, marks);
  return (
    <p className={cx("whitespace-pre-wrap text-lg leading-[1.75] text-text-2 wrap-break-word", className)}>
      {segments.map((seg, i) => {
        const mark = seg.mark;
        if (!mark) return <Fragment key={i}>{seg.text}</Fragment>;
        const lit = mark.lit !== false;
        const cls = cx(
          markBase,
          lit ? toneClass[mark.tone] : unlit,
          lit && mark.pulse && "animate-phrase-pulse",
          mark.active && "animate-pulse-ring outline-1 outline-offset-2 outline-text-2",
        );
        const sr = mark.label && <span className="sr-only"> ({mark.label})</span>;
        if (onSelect && mark.evidenceIds?.length) {
          return (
            // An inline phrase in running text: exempt from the 44px target size (WCAG 2.5.8 inline).
            <button
              key={i}
              type="button"
              title={mark.label}
              onClick={() => onSelect(mark)}
              aria-label={`${seg.text}${mark.label ? ` (${mark.label})` : ""}: show the evidence`}
              className="inline cursor-pointer text-left align-baseline [font:inherit] focus-visible:outline-offset-2"
            >
              <mark className={cls}>{seg.text}</mark>
            </button>
          );
        }
        return (
          <mark key={i} title={mark.label} className={cls}>
            {seg.text}
            {sr}
          </mark>
        );
      })}
    </p>
  );
}
