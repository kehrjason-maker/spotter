import { describe, expect, it } from "vitest";
import { manualTarget } from "../manual-target";

describe("manualTarget", () => {
  it("berechnet Kohlenhydrate aus den restlichen Kalorien", () => {
    const r = manualTarget({ kcal: 2400, proteinG: 160, fatG: 70 }, { weightKg: 80, bmr: 1750 });
    expect(r.ok).toBe(true);
    expect(r.carbsG).toBe(Math.round((2400 - 640 - 630) / 4));
    expect(r.warnings).toEqual([]);
  });
  it("blockiert unsichere Ziele", () => {
    expect(manualTarget({ kcal: 1000, proteinG: 100, fatG: 40 }, { weightKg: 70, bmr: null }).ok).toBe(false);
    expect(manualTarget({ kcal: 1800, proteinG: 200, fatG: 120 }, { weightKg: 70, bmr: null }).ok).toBe(false);
    expect(manualTarget({ kcal: 2000, proteinG: 150, fatG: 30 }, { weightKg: 80, bmr: null }).errors[0]).toContain("Fett");
  });
  it("warnt unter dem Grundumsatz, blockiert aber nicht", () => {
    const r = manualTarget({ kcal: 1500, proteinG: 130, fatG: 50 }, { weightKg: 75, bmr: 1650 });
    expect(r.ok).toBe(true);
    expect(r.warnings.join(" ")).toContain("Grundumsatz");
  });
});
