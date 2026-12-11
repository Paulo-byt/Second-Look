import { describe, expect, it } from "vitest";
import { formatAmount, languageName } from "@/lib/labels";

// Intl puts a no-break space between the currency code and the number.
const fmt = (currency: string | null, value: number | null) => formatAmount(currency, value)?.replace(/ /g, " ") ?? null;

describe("formatAmount", () => {
  it("shows whole amounts without trailing decimals", () => {
    expect(fmt("NGN", 2000)).toBe("NGN 2,000");
    expect(fmt("GBP", 45000)).toBe("GBP 45,000");
  });

  it("keeps real decimals", () => {
    expect(fmt("USD", 12.75)).toBe("USD 12.75");
  });

  it("handles a missing value or currency", () => {
    expect(fmt("NGN", null)).toBeNull();
    expect(fmt(null, 850)).toBe("850");
  });
});

describe("languageName", () => {
  it("names Nigerian Pidgin", () => {
    expect(languageName("pcm")).toBe("Nigerian Pidgin");
  });
});
