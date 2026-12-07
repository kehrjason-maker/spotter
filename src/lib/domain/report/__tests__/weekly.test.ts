import { describe, expect, it } from "vitest";
import type { Muscle } from "../../muscles";
import { compareVolume, directIndirectSets, effectiveSets, nutritionWeek, weightWeek } from "../weekly";

const lookup = (id: string) =>
  ({
    bench: { primary: ["chest"] as Muscle[], secondary: ["triceps", "front_delts"] as Muscle[] },
    curl: { primary: ["biceps"] as Muscle[], secondary: [] as Muscle[] },
  })[id];

describe("effectiveSets", () => {
  it("zählt Hilfsmuskeln zur Hälfte und ignoriert unbekannte Übungen", () => {
    const m = effectiveSets(
      [
        { exerciseId: "bench", sets: 4 },
        { exerciseId: "curl", sets: 3 },
        { exerciseId: "unknown", sets: 5 },
      ],
      lookup,
    );
    expect(m.get("chest")).toBe(4);
    expect(m.get("triceps")).toBe(2);
    expect(m.get("biceps")).toBe(3);
    expect(m.size).toBe(4);
  });
});

describe("compareVolume", () => {
  it("bewertet je Muskel gegen den Plan", () => {
    const actual = new Map<Muscle, number>([["chest", 9], ["biceps", 2], ["triceps", 6], ["calves", 3]]);
    const planned = new Map<Muscle, number>([["chest", 10], ["biceps", 6], ["triceps", 4]]);
    const rows = compareVolume(actual, planned);
    const by = Object.fromEntries(rows.map((r) => [r.muscle, r.status]));
    expect(by).toEqual({ chest: "on", biceps: "under", triceps: "over", calves: "extra" });
    expect(rows[0].muscle).toBe("chest");
  });
  it("ohne Plan nur Ist-Werte", () => {
    const rows = compareVolume(new Map<Muscle, number>([["chest", 3]]), null);
    expect(rows).toEqual([{ muscle: "chest", actual: 3, planned: null, status: null }]);
  });
  it("geplant, aber nicht trainiert", () => {
    const rows = compareVolume(new Map(), new Map<Muscle, number>([["quads", 8]]));
    expect(rows).toEqual([{ muscle: "quads", actual: 0, planned: 8, status: "under" }]);
  });
});

describe("nutritionWeek", () => {
  const monday = "2026-11-30";
  it("Schnitt nur über vollständige Tage, Einträge außerhalb der Woche zählen nicht", () => {
    const w = nutritionWeek(
      [
        { date: "2026-11-30", kcal: 2000, proteinG: 150 },
        { date: "2026-12-01", kcal: 1800, proteinG: 120 },
        { date: "2026-12-01", kcal: 400, proteinG: null },
        { date: "2026-12-02", kcal: null, proteinG: 20 },
        { date: "2026-12-07", kcal: 5000, proteinG: 300 },
      ],
      monday,
      { kcal: 2100, proteinG: 140 },
    );
    expect(w.daysWithEntries).toBe(3);
    expect(w.completeDays).toBe(2);
    expect(w.avgKcal).toBe(2100);
    expect(w.proteinDays).toBe(2);
    expect(w.avgProteinG).toBe(85);
    expect(w.targetKcal).toBe(2100);
  });
  it("ohne Einträge und ohne Ziel null statt 0", () => {
    const w = nutritionWeek([], monday, null);
    expect(w).toMatchObject({ daysWithEntries: 0, avgKcal: null, avgProteinG: null, targetKcal: null });
  });
});

describe("weightWeek", () => {
  const monday = "2026-11-30";
  it("Trendänderung gegenüber der Vorwoche", () => {
    const w = weightWeek(
      [
        { date: "2026-11-25", weightKg: 80 },
        { date: "2026-11-28", weightKg: 80 },
        { date: "2026-12-02", weightKg: 79 },
        { date: "2026-12-05", weightKg: 79 },
        { date: "2026-12-08", weightKg: 70 },
      ],
      monday,
    );
    expect(w.weighIns).toBe(2);
    expect(w.changeKg).not.toBeNull();
    expect(w.changeKg!).toBeLessThan(0);
    expect(w.changeKg!).toBeGreaterThan(-1);
  });
  it("ohne Messung in der Vorwoche keine Änderung", () => {
    const w = weightWeek([{ date: "2026-12-01", weightKg: 80 }], monday);
    expect(w).toEqual({ weighIns: 1, trendEndKg: 80, changeKg: null });
  });
});

describe("directIndirectSets", () => {
  it("trennt direkte und indirekte Sätze und liefert sie in der Volumenzeile", () => {
    const items = [
      { exerciseId: "bench", sets: 4 },
      { exerciseId: "curl", sets: 3 },
    ];
    const split = directIndirectSets(items, lookup);
    expect(split.get("chest")).toEqual({ direct: 4, indirect: 0 });
    expect(split.get("triceps")).toEqual({ direct: 0, indirect: 4 });
    const rows = compareVolume(effectiveSets(items, lookup), null, split);
    expect(rows.find((r) => r.muscle === "triceps")).toMatchObject({ actual: 2, direct: 0, indirect: 4 });
  });
});
