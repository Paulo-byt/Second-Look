import { BadgeCheck, CircleDashed, CircleMinus, OctagonAlert, TriangleAlert } from "lucide-react";
import type { ToolStatus } from "@/lib/tools/types";
import { cx } from "@/lib/cx";
import { statusStyles } from "./status";

const ICON: Record<ToolStatus, typeof OctagonAlert> = {
  red: OctagonAlert,
  amber: TriangleAlert,
  // Green means one thing: a match with the claimed brand's official website.
  green: BadgeCheck,
  unknown: CircleMinus,
};

/** A finished check's result, as an icon in its status colour (neutral = no signal either way). */
export function StatusIcon({ status, unavailable, className }: { status: ToolStatus; unavailable?: boolean; className?: string }) {
  const Icon = unavailable && status === "unknown" ? CircleDashed : ICON[status];
  return (
    <span className={cx("inline-flex", className)}>
      <Icon aria-hidden className={cx("size-4.5", statusStyles[status].text)} strokeWidth={2} />
      <span className="sr-only">{unavailable && status === "unknown" ? "Couldn't check" : statusStyles[status].label}</span>
    </span>
  );
}
