/**
 * Mirror of the colour tokens in app/globals.css, for the /styleguide page.
 * app/globals.css is the source of truth; tests/design-tokens.test.ts fails if these drift.
 */
export const colorGroups = [
  {
    title: "Surfaces",
    tokens: [
      { name: "bg", value: "#0B0C0E", use: "Page background" },
      { name: "surface", value: "#111316", use: "Cards" },
      { name: "surface-2", value: "#14171A", use: "Inputs, insets" },
      { name: "raised", value: "#171A1E", use: "Hover, raised items" },
    ],
  },
  {
    title: "Lines",
    tokens: [
      { name: "hairline", value: "#1F2226", use: "Card borders" },
      { name: "border", value: "#23262B", use: "Controls" },
      { name: "border-strong", value: "#2C3035", use: "Hover, emphasis" },
    ],
  },
  {
    title: "Text",
    tokens: [
      { name: "text", value: "#ECEBE6", use: "Primary text, primary button" },
      { name: "text-2", value: "#D9D8D3", use: "Body copy" },
      { name: "muted", value: "#A3A5A8", use: "Secondary copy" },
      { name: "subtle", value: "#8C8F93", use: "Labels, eyebrows (smallest text allowed)" },
      { name: "faint", value: "#6F7276", use: "Decorative only: never for text under 18px" },
    ],
  },
  {
    title: "Evidence (colour only here)",
    tokens: [
      { name: "red", value: "#FF5A3C", use: "Red flag: dots, underlines" },
      { name: "red-text", value: "#FF7A60", use: "Red text on dark" },
      { name: "amber", value: "#F2B544", use: "Warning" },
      { name: "green", value: "#4CC38A", use: "Official match only: matches the brand's official website" },
    ],
  },
] as const;

export const radii = [
  { name: "control", value: "12px", use: "Inputs, evidence values" },
  { name: "button", value: "14px", use: "Buttons" },
  { name: "button-lg", value: "16px", use: "Large buttons" },
  { name: "card", value: "20px", use: "Cards, evidence rows" },
  { name: "card-lg", value: "22px", use: "Verdict banner" },
  { name: "panel", value: "30px", use: "Hero panels" },
  { name: "full", value: "9999px", use: "Pills, chips, dots" },
] as const;

type TokenName = (typeof colorGroups)[number]["tokens"][number]["name"];

/** Every colour token by name, plus the evidence edges (40% alpha), for canvas drawing (share image). */
export const TOKEN_COLORS: Record<TokenName | "red-edge" | "amber-edge", string> = {
  ...(Object.fromEntries(colorGroups.flatMap((g) => g.tokens.map((t) => [t.name, t.value]))) as Record<TokenName, string>),
  "red-edge": "rgb(255 90 60 / 0.4)",
  "amber-edge": "rgb(242 181 68 / 0.4)",
};
