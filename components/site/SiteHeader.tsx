import { botUsername } from "@/lib/site";
import { AnnouncementBar } from "./AnnouncementBar";
import { SiteNav } from "./SiteNav";

/** Announcement bar (only when the Telegram bot is set up, so it never promises what isn't there) + nav. */
export function SiteHeader() {
  const bot = botUsername();
  return (
    <>
      {bot && <AnnouncementBar href="/#telegram" />}
      <SiteNav telegram={!!bot} />
    </>
  );
}
