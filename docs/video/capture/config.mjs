import path from "node:path";

/** The production site: every frame of the video comes from here. */
export const SITE = "https://getsecond-look.vercel.app";

/** The Chromium headless shell Playwright already installed on this machine (no second download). */
export const CHROME =
  process.env.CHROME_PATH ??
  path.join(process.env.LOCALAPPDATA ?? "", "ms-playwright", "chromium_headless_shell-1255", "chrome-headless-shell-win64", "chrome-headless-shell.exe");

export const FPS = 30;
