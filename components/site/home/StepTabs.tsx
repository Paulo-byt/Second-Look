"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "@/lib/cx";
import { nextTab } from "@/lib/tabs";

export interface StepTab {
  id: string;
  label: string;
  title: string;
  body: string;
  /** A real component, rendered on the server with sample data. */
  panel: ReactNode;
}

/**
 * Numbered steps with a live product panel: click or use the arrow keys (Home/End too). Nothing
 * advances on its own. Side-by-side on large screens; a vertical stack on small ones.
 */
export function StepTabs({ steps }: { steps: StepTab[] }) {
  const [active, setActive] = useState(0);
  const base = useId();
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    const next = nextTab(e.key, i, steps.length);
    if (next === null) return;
    e.preventDefault();
    setActive(next);
    tabs.current[next]?.focus();
  }

  return (
    <div className="mt-12 grid gap-6 lg:mt-14 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:gap-10">
      <div role="tablist" aria-label="How a check works" aria-orientation="vertical" className="flex flex-col gap-2">
        {steps.map((s, i) => {
          const selected = i === active;
          return (
            <button
              key={s.id}
              ref={(el) => {
                tabs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`${base}-tab-${s.id}`}
              aria-selected={selected}
              aria-controls={`${base}-panel-${s.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActive(i)}
              onKeyDown={(e) => onKeyDown(e, i)}
              className={cx(
                "group flex min-h-11 w-full gap-4 rounded-card border px-4 py-4 text-left transition-[background-color,border-color] duration-200 ease-out-soft sm:px-5",
                selected ? "border-border-strong bg-surface" : "border-transparent hover:bg-surface/60",
              )}
            >
              <span className={cx("font-mono text-label leading-[1.75] tabular-nums", selected ? "text-text-2" : "text-subtle")}>
                {String(i + 1).padStart(2, "0")}
              </span>
              <span className="min-w-0">
                <span className={cx("block font-medium", selected ? "text-text" : "text-muted group-hover:text-text-2")}>
                  {s.label}
                  <span className="text-subtle"> · </span>
                  <span className={selected ? "text-text-2" : undefined}>{s.title}</span>
                </span>
                <span className={cx("mt-1.5 text-[0.9375rem] leading-snug text-muted", selected ? "block" : "hidden lg:block")}>{s.body}</span>
              </span>
            </button>
          );
        })}
      </div>

      {steps.map((s, i) => (
        <div
          key={s.id}
          role="tabpanel"
          id={`${base}-panel-${s.id}`}
          aria-labelledby={`${base}-tab-${s.id}`}
          hidden={i !== active}
          tabIndex={0}
          className="min-w-0 rounded-panel border border-hairline bg-bg p-2.5 outline-offset-4 sm:p-3"
        >
          <div className="animate-fade">{s.panel}</div>
        </div>
      ))}
    </div>
  );
}
