import { cx } from "@/lib/cx";

/** Two concentric circles with a red centre dot: a lens taking a second look. */
export function LogoMark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={cx("size-6", className)}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      fill="none"
    >
      <circle cx="12" cy="12" r="10.25" stroke="var(--color-text)" strokeWidth="1.5" />
      <circle cx="12" cy="12" r="5.5" stroke="var(--color-text)" strokeWidth="1.5" />
      <circle cx="12" cy="12" r="2" fill="var(--color-red)" />
    </svg>
  );
}
