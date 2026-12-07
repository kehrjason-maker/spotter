import { describe, expect, it } from "vitest";
import { entryFromFood, type FoodItem } from "../diary";
import { foodKey, lastUsedAmount, mergePortions, validatePortion } from "../portions";

const whey: FoodItem = {
  id: null,
  name: "Whey Protein Vanille",
  brand: "Beispiel",
  barcode: "4000000000000",
  basis: "100g",
  per100: { kcal: 380, proteinG: 75, carbsG: 8, fatG: 5, fiberG: null, sugarG: null, saturatedFatG: null, saltG: null },
  portions: [{ label: "Portion (30 g)", grams: 30, estimated: false }],
  source: "open_food_facts",
  quality: "verified",
};
const meta = { id: "e1", date: "2026-12-07", slot: "snack" as const, now: "2026-12-07T10:00:00Z" };

describe("foodKey", () => {
  it("nutzt ID, sonst Barcode, sonst Name", () => {
    expect(foodKey({ ...whey, id: "abc" })).toBe("food:abc");
    expect(foodKey(whey)).toBe("ean:4000000000000");
    expect(foodKey({ ...whey, barcode: null, brand: null, name: "Banane " })).toBe("basic:banane");
  });
});

describe("mergePortions", () => {
  it("stellt eigene Portionen voran und überschreibt gleichnamige", () => {
    const own = [
      { id: "p1", foodKey: "ean:4000000000000", label: "1 Scoop", grams: 32, estimated: false },
      { id: "p2", foodKey: "ean:4000000000000", label: "portion (30 g)", grams: 31, estimated: false },
      { id: "p3", foodKey: "ean:999", label: "fremd", grams: 10, estimated: false },
    ];
    const merged = mergePortions(whey, own);
    expect(merged.map((p) => p.label)).toEqual(["1 Scoop", "portion (30 g)"]);
    expect(merged[0].ownId).toBe("p1");
  });
});

describe("validatePortion", () => {
  it("verlangt Bezeichnung und plausible Gramm", () => {
    expect(validatePortion("1 Scoop", 30)).toBeNull();
    expect(validatePortion(" ", 30)).toMatch(/Bezeichnung/);
    expect(validatePortion("1 Scoop", null)).toMatch(/Gramm/);
    expect(validatePortion("1 Scoop", 0)).toMatch(/Gramm/);
    expect(validatePortion("1 Scoop", 6000)).toMatch(/5000/);
    expect(validatePortion("x".repeat(41), 30)).toMatch(/40/);
  });
});

describe("lastUsedAmount", () => {
  it("findet die zuletzt genutzte Portion samt Menge", () => {
    const e = entryFromFood(whey, { quantity: 2, portion: whey.portions[0] }, meta);
    expect(lastUsedAmount(whey, whey.portions, [e])).toEqual({ portionIdx: 0, quantity: 2 });
  });
  it("erkennt geschätzte Portionen trotz Zusatz im Eintrag", () => {
    const banana: FoodItem = { ...whey, barcode: null, brand: null, name: "Banane", portions: [{ label: "1 Banane", grams: 118, estimated: true }] };
    const e = entryFromFood(banana, { quantity: 1, portion: banana.portions[0] }, meta);
    expect(e.portionLabel).toContain("geschätzt");
    expect(lastUsedAmount(banana, banana.portions, [e])).toEqual({ portionIdx: 0, quantity: 1 });
  });
  it("liefert Gramm, wenn ohne Portion eingetragen", () => {
    const e = entryFromFood(whey, { quantity: 45, portion: null }, meta);
    expect(lastUsedAmount(whey, whey.portions, [e])).toEqual({ portionIdx: -1, quantity: 45 });
  });
  it("ignoriert gelöschte und fremde Einträge", () => {
    const e = entryFromFood(whey, { quantity: 45, portion: null }, meta);
    expect(lastUsedAmount(whey, whey.portions, [{ ...e, deletedAt: "x" }])).toBeNull();
    expect(lastUsedAmount({ ...whey, id: "other" }, whey.portions, [e])).toBeNull();
  });
});
