import type { ToolStatus } from "@/lib/tools/types";
import { cx } from "@/lib/cx";
import { statusStyles } from "./status";

export function StatusDot({ status, className }: { status: ToolStatus; className?: string }) {
  return (
    <span
      role="img"
      aria-label={statusStyles[status].label}
      className={cx("inline-block size-2.5 shrink-0 rounded-full", statusStyles[status].dot, className)}
    />
  );
}
