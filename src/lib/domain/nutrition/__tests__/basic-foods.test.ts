import { describe, expect, it } from "vitest";
import { BASIC_FOODS, searchBasicFoods } from "../basic-foods";
import { energyConflict } from "../nutrients";

describe("Grundnahrungsmittel (lokal, ohne Open Food Facts)", () => {
  it("findet Banane auch bei Mehrzahl und Tippfehler", () => {
    expect(searchBasicFoods("Banane")[0]?.name).toBe("Banane");
    expect(searchBasicFoods("bananen")[0]?.name).toBe("Banane");
    expect(searchBasicFoods("Bnane")[0]?.name).toBe("Banane");
  });

  it("findet Synonyme", () => {
    expect(searchBasicFoods("Möhre")[0]?.name).toBe("Karotte");
    expect(searchBasicFoods("Haferflocken").length).toBeGreaterThan(0);
    expect(searchBasicFoods("Hähnchen").map((f) => f.name)).toContain("Hähnchenbrust, roh");
  });

  it("liefert nichts Erfundenes bei unbekannten Begriffen", () => {
    expect(searchBasicFoods("xyzq")).toEqual([]);
  });

  it("hat plausible, vollständige Werte (EU-Kohlenhydrate ohne Ballaststoffe)", () => {
    const ids = new Set<number>();
    for (const b of BASIC_FOODS) {
      expect(ids.has(b.fdcId)).toBe(false);
      ids.add(b.fdcId);
      const v = b.food.per100;
      expect(v.kcal).not.toBeNull();
      expect(energyConflict(v)).toBeNull();
      for (const p of b.food.portions) expect(p.estimated).toBe(true);
    }
    const banane = BASIC_FOODS.find((b) => b.food.name === "Banane")!.food;
    expect(banane.per100).toMatchObject({ kcal: 89, carbsG: 20.2, fiberG: 2.6, saltG: 0 });
    expect(banane.source).toBe("spotter_curated");
  });
});
