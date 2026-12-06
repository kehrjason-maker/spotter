import { describe, expect, it } from "vitest";
import { copyEntries, deleteEntry, editManualEntry, entryFromFood, manualEntry, mergeEntries, moveEntry, rescaleEntry, summarizeDay, type FoodItem } from "../diary";
import { energyConflict } from "../nutrients";

const now = "2026-12-06T08:00:00.000Z";
let n = 0;
const id = () => `e${++n}`;
const meta = (slot: "breakfast" | "lunch" | "snack" | "custom" = "breakfast", label?: string) => ({ id: id(), date: "2026-12-06", slot, label, now });

const pudding: FoodItem = {
  id: "f1",
  name: "High Protein Pudding Schoko",
  brand: "Ehrmann",
  barcode: "4002971243703",
  basis: "100g",
  per100: { kcal: 75, proteinG: 10, carbsG: 5.4, fatG: 1.5, fiberG: null, sugarG: 4.4, saturatedFatG: 1, saltG: 0.2 },
  portions: [{ label: "Becher", grams: 200, estimated: false }],
  source: "open_food_facts",
  quality: "unverified",
};

describe("entryFromFood", () => {
  it("rechnet Portionen in Gramm um und speichert einen Snapshot", () => {
    const e = entryFromFood(pudding, { quantity: 1, portion: pudding.portions[0] }, meta());
    expect(e.amountG).toBe(200);
    expect(e.nutrients).toEqual({ kcal: 150, proteinG: 20, carbsG: 10.8, fatG: 3, fiberG: null });
    expect(e.name).toBe("High Protein Pudding Schoko (Ehrmann)");
    expect(e.portionLabel).toBe("Becher");
  });

  it("markiert geschätzte Portionsgrößen", () => {
    const e = entryFromFood({ ...pudding, portions: [{ label: "Stück", grams: 150, estimated: true }] }, { quantity: 2, portion: { label: "Stück", grams: 150, estimated: true } }, meta());
    expect(e.amountG).toBe(300);
    expect(e.portionLabel).toBe("Stück (geschätzt)");
  });

  it("lehnt Menge 0 und unrealistische Mengen ab", () => {
    expect(() => entryFromFood(pudding, { quantity: 0, portion: null }, meta())).toThrow();
    expect(() => entryFromFood(pudding, { quantity: 6000, portion: null }, meta())).toThrow();
  });
});

describe("manualEntry", () => {
  it("speichert nur angegebene Werte, fehlende bleiben leer", () => {
    const e = manualEntry({ name: "Döner", kcal: 700, proteinG: null, carbsG: null, fatG: null }, meta("lunch"));
    expect(e.foodId).toBeNull();
    expect(e.nutrients.proteinG).toBeNull();
  });
  it("verlangt Name und mindestens einen Wert", () => {
    expect(() => manualEntry({ name: " ", kcal: 100, proteinG: null, carbsG: null, fatG: null }, meta())).toThrow();
    expect(() => manualEntry({ name: "x", kcal: null, proteinG: null, carbsG: null, fatG: null }, meta())).toThrow();
  });
});

describe("bearbeiten", () => {
  it("skaliert Nährwerte proportional zur neuen Menge", () => {
    const e = rescaleEntry(entryFromFood(pudding, { quantity: 100, portion: null }, meta()), 250, now);
    expect(e.nutrients.kcal).toBe(188); // 187,5 → 188
    expect(e.nutrients.fiberG).toBeNull();
  });
  it("verschiebt und löscht (weich) Einträge", () => {
    const e = entryFromFood(pudding, { quantity: 100, portion: null }, meta());
    expect(moveEntry(e, "snack", now).slot).toBe("snack");
    expect(deleteEntry(e, now).deletedAt).toBe(now);
  });
  it("kopiert mit neuen IDs auf einen anderen Tag, ohne gelöschte", () => {
    const a = entryFromFood(pudding, { quantity: 100, portion: null }, meta());
    const b = deleteEntry(entryFromFood(pudding, { quantity: 50, portion: null }, meta()), now);
    const copies = copyEntries([a, b], { date: "2026-12-07" }, id, now);
    expect(copies).toHaveLength(1);
    expect(copies[0].id).not.toBe(a.id);
    expect(copies[0].date).toBe("2026-12-07");
  });
});

describe("summarizeDay", () => {
  it("summiert nur bekannte Werte und zählt fehlende", () => {
    const a = entryFromFood(pudding, { quantity: 200, portion: null }, meta("breakfast"));
    const b = manualEntry({ name: "Kuchen", kcal: 400, proteinG: null, carbsG: null, fatG: null }, meta("snack"));
    const c = deleteEntry(manualEntry({ name: "weg", kcal: 999, proteinG: null, carbsG: null, fatG: null }, meta("snack")), now);
    const d = manualEntry({ name: "Shake", kcal: 200, proteinG: 30, carbsG: null, fatG: null }, meta("custom", "Nach dem Training"));
    const s = summarizeDay([a, b, c, d]);
    expect(s.totals.totals.kcal).toBe(750);
    expect(s.totals.totals.proteinG).toBe(50);
    expect(s.totals.missing.proteinG).toBe(1);
    expect(s.meals.map((m) => m.label)).toEqual(["Frühstück", "Mittagessen", "Abendessen", "Snacks", "Nach dem Training"]);
  });
});

describe("mergeEntries", () => {
  it("lokaler neuerer Stand gewinnt, älterer nicht", () => {
    const s = entryFromFood(pudding, { quantity: 100, portion: null }, meta());
    const newer = { ...s, amountG: 150, updatedAt: "2026-12-06T09:00:00.000Z" };
    const older = { ...s, amountG: 50, updatedAt: "2026-12-06T07:00:00.000Z" };
    expect(mergeEntries([s], [newer])[0].amountG).toBe(150);
    expect(mergeEntries([s], [older])[0].amountG).toBe(100);
  });
});

describe("Plausibilität Kalorien/Makros (Live-Test-Befund)", () => {
  const meta = { id: "m1", date: "2026-12-06", slot: "lunch" as const, now: "2026-12-06T12:00:00Z" };
  it("verhindert 0 kcal bei 20 g Protein, 15 g Kohlenhydraten und 5 g Fett", () => {
    expect(() => manualEntry({ name: "Test", kcal: 0, proteinG: 20, carbsG: 15, fatG: 5 }, meta)).toThrow(/passen nicht zu den Makros/);
    expect(energyConflict({ kcal: 0, proteinG: 20, carbsG: 15, fatG: 5 })).not.toBeNull();
  });
  it("erlaubt fehlende Werte und normale Rundungen", () => {
    expect(() => manualEntry({ name: "Nur Kalorien", kcal: 500, proteinG: null, carbsG: null, fatG: null }, meta)).not.toThrow();
    expect(() => manualEntry({ name: "Nur Protein", kcal: null, proteinG: 30, carbsG: null, fatG: null }, meta)).not.toThrow();
    // 4·20 + 4·15 + 9·5 = 185; Etikett gerundet auf 170
    expect(energyConflict({ kcal: 170, proteinG: 20, carbsG: 15, fatG: 5 })).toBeNull();
    // Rundung bei kleinen Mengen: 1 g Protein, 0 kcal
    expect(energyConflict({ kcal: 0, proteinG: 1, carbsG: 0, fatG: 0.5 })).toBeNull();
  });
  it("erlaubt Erythrit (Kohlenhydrate ohne Kalorien) und Alkohol (Kalorien ohne Makros)", () => {
    expect(energyConflict({ kcal: 0, proteinG: 0, carbsG: 100, fatG: 0 })).toBeNull();
    expect(energyConflict({ kcal: 85, proteinG: 0, carbsG: 0.6, fatG: 0 })).toBeNull();
  });
});

describe("Manuelle Einträge bearbeiten", () => {
  const meta = { id: "m2", date: "2026-12-06", slot: "dinner" as const, now: "2026-12-06T18:00:00Z" };
  it("ersetzt Name und Werte, behält ID, Datum und Mahlzeit; gleiche Prüfung wie beim Anlegen", () => {
    const e = manualEntry({ name: "Pasta", kcal: 700, proteinG: 25, carbsG: null, fatG: 20 }, meta);
    const edited = editManualEntry(e, { name: "Pasta Carbonara", kcal: 820, proteinG: 30, carbsG: 90, fatG: 35 }, "2026-12-06T19:00:00Z");
    expect(edited).toMatchObject({ id: "m2", date: "2026-12-06", slot: "dinner", name: "Pasta Carbonara", updatedAt: "2026-12-06T19:00:00Z" });
    expect(edited.nutrients).toMatchObject({ kcal: 820, proteinG: 30, carbsG: 90, fatG: 35 });
    expect(() => editManualEntry(e, { name: "X", kcal: 0, proteinG: 20, carbsG: 15, fatG: 5 }, "2026-12-06T19:00:00Z")).toThrow();
  });
});
