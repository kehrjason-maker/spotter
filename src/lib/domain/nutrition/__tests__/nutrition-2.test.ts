import { parseFocusParams } from "../focus-params";
import { describe, expect, it } from "vitest";
import { buildActivity, estimateActivityKcal, summarizeActivities } from "../activity";
import { calorieBudget, cleanMealTargets, mealTarget, progressRatio, validateMealTargets } from "../budget";
import { summarizeDay, type DiaryEntry, type FoodItem } from "../diary";
import { dedupeFoods, historyQuery, rankFoods, usageIndex } from "../food-ranking";
import { addItem, defaultServing, finalizeSelection, itemFromEntry, itemFromFood, removeItem, selectionTotals, toggleItem, updateServing, parseStoredSelection } from "../selection";
import { validateWaterAmount, waterTotal } from "../water";

const now = "2026-12-17T12:00:00.000Z";

const food = (over: Partial<FoodItem> = {}): FoodItem => ({
  id: "f1",
  name: "Berliner",
  brand: null,
  barcode: null,
  basis: "100g",
  per100: { kcal: 321.5, proteinG: 8, carbsG: 43.08, fatG: 12.77, fiberG: null, sugarG: null, saturatedFatG: null, saltG: null },
  portions: [{ label: "1 Stück", grams: 65, estimated: false }],
  source: "user",
  quality: "user",
  ...over,
});

describe("Kalorienbudget (Referenzablauf 2.100 kcal)", () => {
  it("Ausgangszustand: 0 gegessen, 2.100 verbleibend, 169 verbrannt getrennt", () => {
    const b = calorieBudget({ goal: 2100, eaten: 0, burned: 169, addBurned: false });
    expect(b).toMatchObject({ budget: 2100, remaining: 2100, burned: 169, burnedAdded: 0, ratio: 0, over: false });
  });
  it("nach dem Berliner: 209 gegessen, 1.891 verbleibend, verbrannt unverändert", () => {
    const item = itemFromFood(food(), { quantity: 1, portion: food().portions[0] }, "e1", now);
    const [entry] = finalizeSelection([item], { date: "2026-12-17", slot: "lunch", label: null, now });
    expect(entry.amountG).toBe(65);
    expect(entry.nutrients).toMatchObject({ kcal: 209, carbsG: 28, proteinG: 5.2, fatG: 8.3 });
    const day = summarizeDay([entry]);
    const b = calorieBudget({ goal: 2100, eaten: day.totals.totals.kcal, burned: 169, addBurned: false });
    expect(b.remaining).toBe(1891);
    expect(b.burned).toBe(169);
    expect(day.meals.find((m) => m.slot === "lunch")?.entries).toHaveLength(1);
  });
  it("verbrannte Kalorien zählen nur nach Einschalten zum Budget", () => {
    expect(calorieBudget({ goal: 2100, eaten: 209, burned: 169, addBurned: true })).toMatchObject({ budget: 2269, remaining: 2060, burnedAdded: 169 });
  });
  it("ohne Ziel kein Budget und kein Fortschritt", () => {
    expect(calorieBudget({ goal: null, eaten: 500, burned: 0, addBurned: true })).toMatchObject({ budget: null, remaining: null, ratio: null, over: false });
  });
  it("über dem Ziel", () => {
    expect(calorieBudget({ goal: 2000, eaten: 2300, burned: 0, addBurned: false })).toMatchObject({ remaining: -300, ratio: 1, over: true });
  });
});

describe("Fortschritt", () => {
  it("Ziel 0 oder fehlend ergibt keinen (vollen) Balken", () => {
    expect(progressRatio(50, 0)).toBeNull();
    expect(progressRatio(50, null)).toBeNull();
    expect(progressRatio(0, 100)).toBe(0);
    expect(progressRatio(150, 100)).toBe(1);
  });
  it("Mahlzeitenziel mit anteiligen Makros", () => {
    const t = mealTarget("lunch", { lunch: 700 }, { kcal: 2100, proteinG: 150, carbsG: 250, fatG: 70 });
    expect(t).toEqual({ kcal: 700, proteinG: 50, carbsG: 83, fatG: 23 });
    expect(mealTarget("dinner", { lunch: 700 }, null)).toBeNull();
  });
  it("Mahlzeitenziele prüfen und bereinigen", () => {
    expect(validateMealTargets({ lunch: 20 }, 2000)).toMatch(/zwischen/);
    expect(validateMealTargets({ lunch: 2000, dinner: 2000 }, 2000)).toMatch(/über/);
    expect(validateMealTargets({ lunch: 700, dinner: null }, 2000)).toBeNull();
    expect(cleanMealTargets({ lunch: 700.4, dinner: null })).toEqual({ lunch: 700 });
    expect(cleanMealTargets({ dinner: null })).toBeNull();
  });
});

describe("Auswahl beim Erfassen", () => {
  const f = food();
  it("Plus ↔ Haken: erneutes Antippen entfernt", () => {
    const item = itemFromFood(f, { quantity: 1, portion: f.portions[0] }, "a", now);
    const one = toggleItem([], item);
    expect(one).toHaveLength(1);
    expect(toggleItem(one, itemFromFood(f, { quantity: 1, portion: f.portions[0] }, "b", now))).toHaveLength(0);
  });
  it("gleiches Lebensmittel ersetzt, behält aber die Eintrags-ID (keine Duplikate)", () => {
    const a = addItem([], itemFromFood(f, { quantity: 1, portion: null }, "a", now));
    const b = addItem(a, itemFromFood(f, { quantity: 2, portion: null }, "b", now));
    expect(b).toHaveLength(1);
    expect(b[0].entry.id).toBe("a");
  });
  it("Speichern ist idempotent: gleiche IDs bei mehrfachem Speichern", () => {
    const items = [itemFromFood(f, { quantity: 1, portion: f.portions[0] }, "x", now)];
    const first = finalizeSelection(items, { date: "2026-12-17", slot: "lunch", label: null, now });
    const second = finalizeSelection(items, { date: "2026-12-17", slot: "lunch", label: null, now: "2026-12-17T12:00:01.000Z" });
    expect(first.map((e) => e.id)).toEqual(second.map((e) => e.id));
  });
  it("Menge ändern rechnet neu, ID bleibt", () => {
    const items = [itemFromFood(f, { quantity: 1, portion: f.portions[0] }, "x", now)];
    const next = updateServing(items, items[0].key, { quantity: 100, portion: null }, now);
    expect(next[0].entry.id).toBe("x");
    expect(next[0].entry.nutrients.kcal).toBe(322);
  });
  it("Menge eines Eintrags ohne Lebensmittel: proportional zum Snapshot", () => {
    const e: DiaryEntry = { id: "old", date: "2026-12-10", slot: "lunch", label: null, foodId: null, name: "Reis", amountG: 200, quantity: null, portionLabel: null, nutrients: { kcal: 260, proteinG: 5.4, carbsG: 56, fatG: 0.6, fiberG: null }, updatedAt: now, deletedAt: null };
    const items = [itemFromEntry(e, "new", now)];
    expect(items[0].entry.id).toBe("new");
    const next = updateServing(items, items[0].key, { quantity: 100, portion: null }, now);
    expect(next[0].entry.nutrients).toMatchObject({ kcal: 130, carbsG: 28, fiberG: null });
  });
  it("Summe der Auswahl, fehlende Werte bleiben fehlend", () => {
    const items = [itemFromFood(f, { quantity: 1, portion: f.portions[0] }, "x", now), itemFromFood(food({ id: "f2", name: "Apfel" }), { quantity: 100, portion: null }, "y", now)];
    const t = selectionTotals(items);
    expect(t.totals.kcal).toBe(531);
    expect(t.missing.fiberG).toBe(2);
    expect(removeItem(items, items[0].key)).toHaveLength(1);
  });
  it("Vorauswahl: zuletzt verwendet, sonst Portion, sonst 100 g", () => {
    expect(defaultServing(f, f.portions, [])).toEqual({ quantity: 1, portion: f.portions[0] });
    expect(defaultServing(food({ portions: [] }), [], [])).toEqual({ quantity: 100, portion: null });
    expect(defaultServing(f, f.portions, [{ foodId: "f1", name: "Berliner", quantity: null, portionLabel: null, amountG: 130, deletedAt: null }])).toEqual({ quantity: 130, portion: null });
  });
  it("beschädigte gespeicherte Auswahl wird verworfen", () => {
    expect(parseStoredSelection("x")).toEqual([]);
    expect(parseStoredSelection([{ key: 1 }, null])).toEqual([]);
  });
});

describe("Suchtreffer ordnen", () => {
  const a = food({ id: "a", name: "Magerquark", source: "open_food_facts", quality: "unverified" });
  const b = food({ id: "b", name: "Magerquark Bio", source: "open_food_facts", quality: "unverified" });
  const own = food({ id: "c", name: "Mein Quark", source: "user" });
  const basic = food({ id: null, name: "Quark, mager", source: "spotter_curated", quality: "verified" });
  const usage = usageIndex([
    { foodId: "b", name: "Magerquark Bio", updatedAt: "2026-12-10T10:00:00Z", deletedAt: null },
    { foodId: "b", name: "Magerquark Bio", updatedAt: "2026-12-11T10:00:00Z", deletedAt: null },
    { foodId: "a", name: "Magerquark", updatedAt: "2026-12-16T10:00:00Z", deletedAt: null },
  ]);
  const favorites = new Set<string>(["food:c"]);
  it("Relevanz: verwendete und favorisierte Treffer zuerst", () => {
    expect(rankFoods([basic, a, b, own], { filter: "all", sort: "relevance", favorites, usage }).map((f) => f.name)).toEqual(["Mein Quark", "Magerquark Bio", "Magerquark", "Quark, mager"]);
  });
  it("Häufig und zuletzt verwendet", () => {
    expect(rankFoods([a, b], { filter: "all", sort: "frequent", favorites, usage })[0].id).toBe("b");
    expect(rankFoods([a, b], { filter: "all", sort: "recent", favorites, usage })[0].id).toBe("a");
  });
  it("Filter: Favoriten, eigene, Grundlebensmittel, Produkte", () => {
    const all = [basic, a, b, own];
    expect(rankFoods(all, { filter: "favorites", sort: "relevance", favorites, usage }).map((f) => f.id)).toEqual(["c"]);
    expect(rankFoods(all, { filter: "own", sort: "relevance", favorites, usage }).map((f) => f.id)).toEqual(["c"]);
    expect(rankFoods(all, { filter: "basic", sort: "relevance", favorites, usage }).map((f) => f.name)).toEqual(["Quark, mager"]);
    expect(rankFoods(all, { filter: "products", sort: "relevance", favorites, usage })).toHaveLength(2);
  });
  it("Duplikate erscheinen nur einmal", () => {
    expect(dedupeFoods([a, { ...a }, food({ id: "z", barcode: "400" }), food({ id: "y", barcode: "400" })])).toHaveLength(2);
  });
  it("Suchverlauf ohne Duplikate durch Groß/Klein oder Umlaute", () => {
    expect(historyQuery("  Hähnchen   Brust ")).toEqual({ query: "Hähnchen Brust", norm: "haehnchen brust" });
    expect(historyQuery("HÄHNCHEN brust")?.norm).toBe("haehnchen brust");
    expect(historyQuery("a")).toBeNull();
  });
});

describe("Aktivitäten", () => {
  it("MET-Schätzung nur über dem Ruheumsatz", () => {
    expect(estimateActivityKcal("walk", 60, 80)).toBe(200);
    expect(estimateActivityKcal("other", 60, 80)).toBeNull();
    expect(estimateActivityKcal("run", 30, null)).toBeNull();
  });
  it("eigene Kalorien haben Vorrang, Schritte ohne Schätzung", () => {
    expect(buildActivity({ kind: "run", durationMin: 30, kcal: 350 }, { id: "1", date: "2026-12-17", weightKg: 80 })).toMatchObject({ kcal: 350, kcalMethod: "user" });
    expect(buildActivity({ kind: "steps", steps: 8000 }, { id: "2", date: "2026-12-17", weightKg: 80 })).toMatchObject({ kcal: null, kcalMethod: null });
    expect(() => buildActivity({ kind: "walk" }, { id: "3", date: "2026-12-17", weightKg: 80 })).toThrow();
    expect(() => buildActivity({ kind: "steps", steps: 1.5 }, { id: "3", date: "2026-12-17", weightKg: 80 })).toThrow();
  });
  it("Tagessumme: Schritte null, wenn keine erfasst", () => {
    const a = buildActivity({ kind: "walk", durationMin: 30, distanceKm: 2.5 }, { id: "1", date: "d", weightKg: 80 });
    expect(summarizeActivities([a])).toMatchObject({ steps: null, distanceKm: 2.5, kcal: 100, withoutKcal: 0 });
    const s = buildActivity({ kind: "steps", steps: 5000 }, { id: "2", date: "d", weightKg: 80 });
    expect(summarizeActivities([a, s]).steps).toBe(5000);
  });
});

describe("Wasser", () => {
  it("prüft Mengen und summiert", () => {
    expect(validateWaterAmount(250)).toBeNull();
    expect(validateWaterAmount(5)).toMatch(/Zwischen/);
    expect(validateWaterAmount(12.5)).toMatch(/ganze/);
    expect(waterTotal([{ amountMl: 250 }, { amountMl: 500 }])).toBe(750);
  });
});

describe("parseFocusParams", () => {
  const p = (q: Record<string, string>, today = "2026-12-17") => parseFocusParams((k) => q[k] ?? null, today);
  it("liest Tag, Mahlzeit und Erfassungsart", () => {
    expect(p({ date: "2026-12-10", slot: "lunch", method: "barcode" })).toEqual({ date: "2026-12-10", slot: "lunch", label: null, method: "barcode" });
  });
  it("fällt bei ungültigen Werten auf heute, Snacks und keine Art zurück", () => {
    expect(p({ date: "2027-02-01", slot: "brunch", method: "telepathie" })).toEqual({ date: "2026-12-17", slot: "snack", label: null, method: null });
    expect(p({ date: "kaputt" }).date).toBe("2026-12-17");
  });
  it("erlaubt höchstens 7 Tage Zukunft", () => {
    expect(p({ date: "2026-12-24" }).date).toBe("2026-12-24");
    expect(p({ date: "2026-12-25" }).date).toBe("2026-12-17");
  });
  it("Name nur für eigene Mahlzeiten, gekürzt", () => {
    expect(p({ slot: "custom" }).label).toBe("Weitere");
    expect(p({ slot: "custom", label: "  Pre-Workout  " }).label).toBe("Pre-Workout");
    expect(p({ slot: "custom", label: "x".repeat(80) }).label).toHaveLength(60);
    expect(p({ slot: "dinner", label: "Pre-Workout" }).label).toBeNull();
  });
});
