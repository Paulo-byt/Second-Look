import type { ComponentProps } from "react";
import { cx } from "@/lib/cx";

export type ChipTone = "neutral" | "outline" | "red" | "amber" | "green";

const tones: Record<ChipTone, string> = {
  neutral: "border-border bg-surface-2 text-text-2",
  outline: "border-border-strong bg-transparent text-muted",
  red: "border-red-edge bg-red-tint text-red-text",
  amber: "border-amber-edge bg-amber-tint text-amber",
  green: "border-green-edge bg-green-tint text-green",
};

const base = "inline-flex items-center gap-2 rounded-full border whitespace-nowrap";

/** Interactive pill, e.g. an example message. 44px tall for touch. */
export function Chip({
  tone = "neutral",
  className,
  type = "button",
  ...props
}: ComponentProps<"button"> & { tone?: ChipTone }) {
  return (
    <button
      type={type}
      className={cx(
        base,
        tones[tone],
        "min-h-11 px-4 text-[0.9375rem] transition-[border-color,color,background-color] duration-150 ease-out-soft hover:border-border-strong hover:bg-raised hover:text-text active:scale-[0.98]",
        className,
      )}
      {...props}
    />
  );
}

/** Static pill for labels and stamps. */
export function Tag({
  tone = "neutral",
  className,
  ...props
}: ComponentProps<"span"> & { tone?: ChipTone }) {
  return (
    <span
      className={cx(base, tones[tone], "h-6 px-2.5 font-mono text-[0.6875rem] uppercase tracking-label", className)}
      {...props}
    />
  );
}
