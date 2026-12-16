import { notFound } from "next/navigation";
import { LogoMark } from "@/components/ui";

/**
 * DEV ONLY: the logo on the page background, screenshotted at several sizes by
 * `node scripts/render-assets.mjs` (Telegram bot photo, app icons, favicon). 404 in production.
 * The mark sits inside the middle 60%, so Telegram's round crop and maskable icons keep it whole.
 */
export default function LogoAsset() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <div id="logo" className="grid size-[512px] place-items-center bg-bg">
      <LogoMark className="size-[300px]" />
    </div>
  );
}
