import { PageFade } from "@/components/site/PageFade";

/** Re-mounts on every navigation: a short fade between pages, never on the first load. */
export default function Template({ children }: { children: React.ReactNode }) {
  return <PageFade>{children}</PageFade>;
}
