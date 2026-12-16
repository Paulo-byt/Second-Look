"use client";

import { useEffect, type ReactNode } from "react";

/** Set once the app has hydrated: only later navigations fade, never the first paint. */
let hydrated = false;

/**
 * A 150 ms opacity fade between pages (app/template.tsx re-mounts this on every navigation).
 * The first load never fades, so the page paints at once even in a background tab or for a
 * crawler. Under prefers-reduced-motion the global rule makes it instant.
 */
export function PageFade({ children }: { children: ReactNode }) {
  const animate = hydrated;
  useEffect(() => {
    hydrated = true;
  }, []);
  return <div className={animate ? "animate-page" : undefined}>{children}</div>;
}
