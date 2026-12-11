import type { ComponentProps, ElementType } from "react";
import { cx } from "@/lib/cx";

type EyebrowProps = ComponentProps<"p"> & {
  /** "pill" adds a border and a red signal dot, for the hero. */
  variant?: "plain" | "pill";
  as?: ElementType;
};

/** Mono, uppercase, tracked label above a heading or section. */
export function Eyebrow({ variant = "plain", as: Tag = "p", className, children, ...props }: EyebrowProps) {
  if (variant === "pill") {
    return (
      <Tag
        className={cx(
          "inline-flex h-8 items-center gap-2.5 rounded-full border border-border bg-surface px-3.5 font-mono text-label uppercase text-muted",
          className,
        )}
        {...props}
      >
        <span aria-hidden className="size-1.5 rounded-full bg-red ring-[3px] ring-red-tint" />
        {children}
      </Tag>
    );
  }
  return (
    <Tag className={cx("font-mono text-label uppercase text-subtle", className)} {...props}>
      {children}
    </Tag>
  );
}
