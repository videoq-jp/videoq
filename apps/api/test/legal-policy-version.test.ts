import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LEGAL_POLICY_VERSION } from "../src/features/billing/checkout-disclosure";

function updatedDate(locale: "ja" | "en", page: "terms" | "privacy" | "refund"): string {
  const url = new URL(`../../web/src/i18n/locales/${locale}/translation.json`, import.meta.url);
  const text: string = JSON.parse(readFileSync(url, "utf8")).legal[page].updated;
  const ja = text.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
  if (ja) return `${ja[1]}-${ja[2].padStart(2, "0")}-${ja[3].padStart(2, "0")}`;
  const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const en = text.match(/([A-Za-z]+) (\d{1,2}), (\d{4})/);
  if (!en) throw new Error(`Unparseable date: ${text}`);
  return `${en[3]}-${String(months.indexOf(en[1]) + 1).padStart(2, "0")}-${en[2].padStart(2, "0")}`;
}

describe("LEGAL_POLICY_VERSION", () => {
  const pages = ["terms", "privacy", "refund"] as const;

  it("matches the dates shown on the ja and en legal pages", () => {
    const dates = pages.flatMap((page) => [updatedDate("ja", page), updatedDate("en", page)]);
    for (const page of pages) expect(updatedDate("en", page)).toBe(updatedDate("ja", page));
    expect(LEGAL_POLICY_VERSION).toBe([...dates].sort().at(-1));
  });
});
