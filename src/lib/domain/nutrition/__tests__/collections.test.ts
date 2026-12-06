import { describe, expect, it } from "vitest";
import { collectionTotals, entriesFromMeal, itemFromEntry, recipeEntry, validateCollection, type CollectionItem, type Recipe } from "../collections";

const item = (name: string, amountG: number | null, kcal: number | null, proteinG: number | null = 10): CollectionItem => ({
  foodId: null,
  name,
  amountG,
  quantity: null,
  portionLabel: null,
  nutrients: { kcal, proteinG, carbsG: 20, fatG: 5, fiberG: null },
});
let n = 0;
const id = () => `e${++n}`;
const NOW = "2026-12-06T10:00:00.000Z";

describe("collectionTotals", () => {
  it("summiert bekannte Werte und lässt unvollständige als unbekannt", () => {
    const t = collectionTotals([item("Haferflocken", 80, 300), item("Milch", 250, 160)]);
    expect(t.nutrients).toEqual({ kcal: 460, proteinG: 20, carbsG: 40, fatG: 10, fiberG: null });
    expect(t.amountG).toBe(330);
    const missing = collectionTotals([item("A", 100, 200), item("B", null, null)]);
    expect(missing.nutrients.kcal).toBeNull();
    expect(missing.amountG).toBeNull();
    expect(missing.missingKcal).toBe(1);
  });
});

describe("entriesFromMeal", () => {
  it("erzeugt einzelne Einträge mit neuen IDs im Ziel-Slot", () => {
    const list = entriesFromMeal({ items: [item("A", 100, 200), item("B", 50, 80)] }, { date: "2026-12-06", slot: "breakfast", now: NOW, id });
    expect(list).toHaveLength(2);
    expect(new Set(list.map((e) => e.id)).size).toBe(2);
    expect(list.every((e) => e.slot === "breakfast" && e.date === "2026-12-06" && e.label === null && e.deletedAt === null)).toBe(true);
    expect(list[1].nutrients.kcal).toBe(80);
  });

  it("übernimmt Snapshot-Werte unverändert aus einem Eintrag", () => {
    const [e] = entriesFromMeal({ items: [item("A", 100, 200)] }, { date: "2026-12-06", slot: "custom", label: "Pre-Workout", now: NOW, id });
    expect(e.label).toBe("Pre-Workout");
    expect(itemFromEntry(e)).toEqual(item("A", 100, 200));
  });
});

describe("recipeEntry", () => {
  const recipe: Recipe = { id: "r1", name: "Chili", servings: 4, instructions: null, items: [item("Hack", 500, 1000, 100), item("Bohnen", 400, 400, 30)] };
  it("rechnet Portionen anteilig um", () => {
    const e = recipeEntry(recipe, 1.5, { id: "x", date: "2026-12-06", slot: "dinner", now: NOW });
    expect(e.name).toBe("Chili");
    expect(e.quantity).toBe(1.5);
    expect(e.portionLabel).toBe("Portion");
    expect(e.amountG).toBe(337.5);
    expect(e.nutrients.kcal).toBe(525);
    expect(e.nutrients.proteinG).toBe(48.8);
    expect(e.nutrients.fiberG).toBeNull();
  });
  it("lehnt ungültige Portionen ab", () => {
    expect(() => recipeEntry(recipe, 0, { id: "x", date: "2026-12-06", slot: "dinner", now: NOW })).toThrow();
  });
});

describe("validateCollection", () => {
  it("prüft Name, Bestandteile und Portionen", () => {
    expect(validateCollection(" ", [item("A", 1, 1)])).toMatch(/Namen/);
    expect(validateCollection("X", [])).toMatch(/Bestandteil/);
    expect(validateCollection("X", [item("A", 1, 1)], 0)).toMatch(/Portionen/);
    expect(validateCollection("X", [item("A", 1, 1)], 4)).toBeNull();
  });
});
