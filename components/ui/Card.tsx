import type { ComponentProps, ElementType } from "react";
import { cx } from "@/lib/cx";

export type CardVariant = "card" | "inset" | "panel";

const variants: Record<CardVariant, string> = {
  card: "rounded-card border border-hairline bg-surface",
  inset: "rounded-card border border-hairline bg-surface-2",
  panel: "rounded-panel border border-hairline bg-surface shadow-hero",
};

type CardProps = ComponentProps<"div"> & { variant?: CardVariant; as?: ElementType };

export function Card({ variant = "card", as: Tag = "div", className, ...props }: CardProps) {
  return <Tag className={cx(variants[variant], className)} {...props} />;
}
