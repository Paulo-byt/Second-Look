// "Forensic night" tokens, copied from app/globals.css (@theme). Colour only on evidence.
import { loadFont as loadGeist } from "@remotion/google-fonts/Geist";
import { loadFont as loadGeistMono } from "@remotion/google-fonts/GeistMono";
import { loadFont as loadSerif } from "@remotion/google-fonts/InstrumentSerif";
import { Easing } from "remotion";

export const C = {
  bg: "#0B0C0E",
  surface: "#111316",
  surface2: "#14171A",
  raised: "#171A1E",
  hairline: "#1F2226",
  border: "#23262B",
  borderStrong: "#2C3035",
  text: "#ECEBE6",
  text2: "#D9D8D3",
  muted: "#A3A5A8",
  subtle: "#8C8F93",
  faint: "#6F7276",
  red: "#FF5A3C",
  redText: "#FF7A60",
  redTint: "rgba(255, 90, 60, 0.12)",
  redEdge: "rgba(255, 90, 60, 0.4)",
  amber: "#F2B544",
  amberTint: "rgba(242, 181, 68, 0.12)",
  amberEdge: "rgba(242, 181, 68, 0.4)",
} as const;

export const R = { control: 12, button: 14, card: 20, cardLg: 22, panel: 30 } as const;
export const SHADOW_HERO = "0 30px 80px rgba(0, 0, 0, 0.45)";

export const SANS = loadGeist("normal", { weights: ["400", "500", "600"], subsets: ["latin", "latin-ext"] }).fontFamily;
export const MONO = loadGeistMono("normal", { weights: ["400", "500"], subsets: ["latin"] }).fontFamily;
export const SERIF = loadSerif("italic", { weights: ["400"], subsets: ["latin"] }).fontFamily;

/** ease-out-soft: cubic-bezier(0.22, 1, 0.36, 1) */
export const easeOutSoft = Easing.bezier(0.22, 1, 0.36, 1);
/** Camera moves: slow, symmetric. */
export const easeCam = Easing.bezier(0.45, 0, 0.55, 1);

/** text-label: 12px mono, uppercase, 0.09em (scaled for 1080p video). */
export const label = (size = 18) =>
  ({ fontFamily: MONO, fontSize: size, letterSpacing: "0.09em", textTransform: "uppercase", lineHeight: 1.2 }) as const;
