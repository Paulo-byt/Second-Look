import type { ComponentProps } from "react";
import { cx } from "@/lib/cx";

export type ButtonVariant = "primary" | "secondary";
export type ButtonSize = "md" | "lg";

const base =
  "inline-flex shrink-0 select-none items-center justify-center gap-2 font-medium whitespace-nowrap transition-[background-color,border-color,color,transform] duration-150 ease-out-soft active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 [&_svg]:shrink-0";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-text text-bg hover:bg-text-2",
  secondary: "border border-border bg-transparent text-text hover:border-border-strong hover:bg-surface-2",
};

const sizes: Record<ButtonSize, string> = {
  md: "min-h-11 rounded-button px-4 text-base",
  lg: "min-h-13 rounded-button-lg px-6 text-base",
};

/** Class string for things that look like a button but aren't one (e.g. a file-input <label>). */
export function buttonClasses(variant: ButtonVariant = "primary", size: ButtonSize = "md", className?: string) {
  return cx(base, variants[variant], sizes[size], className);
}

export type ButtonProps = ComponentProps<"button"> & { variant?: ButtonVariant; size?: ButtonSize };

export function Button({ variant = "primary", size = "md", className, type = "button", ...props }: ButtonProps) {
  return <button type={type} className={buttonClasses(variant, size, className)} {...props} />;
}
