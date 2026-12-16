import type { ToolStatus } from "@/lib/tools/types";

/** Class sets per evidence status. Colour appears only on evidence (design rule). */
export const statusStyles: Record<
  ToolStatus,
  { dot: string; tint: string; text: string; label: string }
> = {
  red: {
    dot: "bg-red ring-4 ring-red-tint",
    tint: "bg-red-tint border-red-edge",
    text: "text-red-text",
    label: "Red flag",
  },
  amber: {
    dot: "bg-amber ring-4 ring-amber-tint",
    tint: "bg-amber-tint border-amber-edge",
    text: "text-amber",
    label: "Warning",
  },
  green: {
    dot: "bg-green ring-4 ring-green-tint",
    tint: "bg-green-tint border-green-edge",
    text: "text-green",
    // Green means one thing: matches the brand's official website.
    label: "Official match",
  },
  unknown: {
    dot: "border-[1.5px] border-subtle bg-transparent",
    tint: "bg-surface-2 border-border-strong",
    text: "text-muted",
    label: "Unconfirmed",
  },
};
