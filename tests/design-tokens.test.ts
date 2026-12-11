import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { colorGroups, radii } from "@/lib/design-tokens";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

describe("design tokens", () => {
  it("styleguide colours match app/globals.css", () => {
    for (const group of colorGroups)
      for (const t of group.tokens) expect(css, `--color-${t.name}`).toContain(`--color-${t.name}: ${t.value};`);
  });

  it("styleguide radii match app/globals.css", () => {
    for (const r of radii) if (r.name !== "full") expect(css).toContain(`--radius-${r.name}: ${r.value};`);
  });

  it("switches off Tailwind's default palette, fonts and radii", () => {
    for (const ns of ["color", "font", "radius", "shadow"]) expect(css).toContain(`--${ns}-*: initial;`);
  });
});
