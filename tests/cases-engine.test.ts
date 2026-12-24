import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { MarketSkin } from "@/app/data";
import { buildAllCases, isRareCaseDrop, rollCaseItem, TARGET_RTP } from "@/lib/cases-engine";

function loadMarketSkins(): MarketSkin[] {
  const filePath = path.join(process.cwd(), "public", "data", "cs2-market.json");
  const raw = fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
  return JSON.parse(raw) as MarketSkin[];
}

describe("cases economy engine (92% RTP)", () => {
  const marketSkins = loadMarketSkins();
  const cases = buildAllCases(marketSkins);

  it("builds 8 curated cases using only live steamstatic images", () => {
    expect(cases).toHaveLength(8);
    for (const c of cases) {
      expect(c.items.length).toBeGreaterThanOrEqual(8);
      for (const item of c.items) {
        expect(item.image).toContain("steamstatic.com");
        expect(item.probability).toBeGreaterThan(0);
      }
      const probSum = c.items.reduce((acc, i) => acc + i.probability, 0);
      expect(probSum).toBeCloseTo(1, 4);
    }
  });

  it("calibrates every case RTP near 92% (±1.5%)", () => {
    for (const c of cases) {
      expect(c.actualRtp).toBeGreaterThanOrEqual(TARGET_RTP - 0.015);
      expect(c.actualRtp).toBeLessThanOrEqual(TARGET_RTP + 0.015);
    }
  });

  it("rolls valid items and flags rare drops correctly", () => {
    const firstCase = cases[0];
    expect(rollCaseItem(firstCase.items, () => 0)).toEqual(firstCase.items[0]);
    expect(rollCaseItem(firstCase.items, () => 0.99999)).toEqual(
      firstCase.items[firstCase.items.length - 1],
    );
    expect(isRareCaseDrop({ price: firstCase.definition.price * 2, category: "rifles" }, firstCase.definition.price)).toBe(true);
    expect(isRareCaseDrop({ price: firstCase.definition.price * 0.5, category: "pistols" }, firstCase.definition.price)).toBe(false);
    expect(isRareCaseDrop({ price: 500, category: "knives" }, 1000)).toBe(true);
  });
});
