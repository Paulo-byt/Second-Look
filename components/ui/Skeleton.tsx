import { cx } from "@/lib/cx";

/** Shimmer placeholder. Never a spinner. Size and radius come from className. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx("shimmer", className)} />;
}
