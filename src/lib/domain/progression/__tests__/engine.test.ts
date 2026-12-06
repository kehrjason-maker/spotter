import { describe, expect, it } from "vitest";
import {
  assessFatigue,
  detectPersonalRecords,
  emptyBests,
  estimateOneRepMax,
  recommendProgression,
  repProgression,
  roundToIncrement,
  workingWeight,
  type ProgressionInput,
  type SessionPerformance,
} from "../engine";

const s = (date: string, ...sets: [number, number, number?][]): SessionPerformance => ({
  date,
  sets: sets.map(([weightKg, reps, rir]) => ({ weightKg, reps, rir: rir ?? null })),
});

const base: Omit<ProgressionInput, "history"> = {
  repMin: 8,
  repMax: 12,
  targetRir: 2,
  targetSets: 3,
  incrementKg: 2.5,
};

describe("e1RM", () => {
  it("berechnet Epley inkl. RIR", () => {
    expect(estimateOneRepMax(100, 1)).toBe(100);
    expect(estimateOneRepMax(100, 5)).toBe(116.7);
    expect(estimateOneRepMax(100, 5, 1)).toBe(120);
  });
  it("liefert null bei ungültigen oder zu hohen Wiederholungen", () => {
    expect(estimateOneRepMax(0, 5)).toBeNull();
    expect(estimateOneRepMax(50, 20)).toBeNull();
  });
});

describe("Wiederholungsprogression", () => {
  it("gleicht schwächere Sätze an (Spec-Beispiel 80×10/9/8 → 10/10/9)", () => {
    expect(repProgression([10, 9, 8], 3, 12)).toEqual([10, 10, 9]);
  });
  it("steigert den ersten Satz, wenn alle Sätze gleich sind", () => {
    expect(repProgression([9, 9, 9], 3, 12)).toEqual([10, 9, 9]);
  });
  it("respektiert das obere Ende des Bereichs", () => {
    expect(repProgression([12, 11, 12], 3, 12)).toEqual([12, 12, 12]);
  });
  it("füllt fehlende Sätze auf", () => {
    expect(repProgression([10, 9], 3, 12)).toEqual([10, 10, 10]);
  });
});

describe("recommendProgression", () => {
  it("gibt beim ersten Mal eine Startempfehlung", () => {
    const r = recommendProgression({ ...base, history: [] });
    expect(r.kind).toBe("first_session");
    expect(r.targets).toHaveLength(3);
  });

  it("empfiehlt Wiederholungssteigerung im Zielbereich (Spec-Beispiel)", () => {
    const r = recommendProgression({ ...base, history: [s("2026-12-05", [80, 10, 2], [80, 9, 2], [80, 8, 2])] });
    expect(r.kind).toBe("increase_reps");
    expect(r.targets).toEqual([
      { weightKg: 80, reps: 10 },
      { weightKg: 80, reps: 10 },
      { weightKg: 80, reps: 9 },
    ]);
    expect(r.reason).toMatch(/80 kg/);
  });

  it("erhöht das Gewicht erst nach bestätigter Leistung über mehrere Einheiten", () => {
    const single = recommendProgression({ ...base, history: [s("2026-12-05", [80, 12, 2], [80, 12, 2], [80, 12, 2])] });
    expect(single.kind).toBe("hold");

    const confirmed = recommendProgression({
      ...base,
      history: [s("2026-12-05", [80, 12, 2], [80, 12, 2], [80, 12, 2]), s("2026-12-02", [80, 11, 2], [80, 11, 2], [80, 10, 2])],
    });
    expect(confirmed.kind).toBe("increase_weight");
    expect(confirmed.targets[0].weightKg).toBe(82.5);
    expect(confirmed.targets[0].reps).toBeGreaterThanOrEqual(8);
    expect(confirmed.targets[0].reps).toBeLessThanOrEqual(12);
    expect(confirmed.basedOnSessions).toBe(2);
  });

  it("erhöht direkt, wenn die Last eindeutig zu leicht war (RIR deutlich über Ziel)", () => {
    const r = recommendProgression({ ...base, history: [s("2026-12-05", [60, 12, 5], [60, 12, 5], [60, 12, 4])] });
    expect(r.kind).toBe("increase_weight");
    expect(r.flags).toContain("too_light");
  });

  it("steigert nicht, wenn die Sätze bis zum Versagen gingen", () => {
    const r = recommendProgression({
      ...base,
      history: [s("2026-12-05", [80, 12, 0], [80, 12, 0], [80, 12, 0]), s("2026-12-02", [80, 11, 1], [80, 11, 1], [80, 11, 1])],
    });
    expect(r.kind).toBe("hold");
    expect(r.flags).toContain("grinding");
  });

  it("hält das Gewicht nach einmaligem Unterschreiten des Bereichs", () => {
    const r = recommendProgression({ ...base, history: [s("2026-12-05", [80, 7], [80, 6], [80, 6]), s("2026-12-02", [80, 9], [80, 8], [80, 8])] });
    expect(r.kind).toBe("hold");
    expect(r.targets[0]).toEqual({ weightKg: 80, reps: 8 });
  });

  it("reduziert das Gewicht nach wiederholtem Unterschreiten", () => {
    const r = recommendProgression({ ...base, history: [s("2026-12-05", [80, 6], [80, 6], [80, 5]), s("2026-12-02", [80, 7], [80, 6], [80, 6])] });
    expect(r.kind).toBe("reduce_weight");
    expect(r.targets[0].weightKg).toBe(72.5);
    expect(r.flags).toContain("regression");
  });

  it("erkennt Stagnation über drei Einheiten", () => {
    const r = recommendProgression({
      ...base,
      history: [
        s("2026-12-05", [80, 10], [80, 9], [80, 8]),
        s("2026-12-02", [80, 10], [80, 9], [80, 9]),
        s("2026-11-29", [80, 10], [80, 9], [80, 8]),
      ],
    });
    expect(r.flags).toContain("stagnation");
    expect(r.reason).toMatch(/drei Einheiten/);
  });

  it("steigert bei Körpergewichtsübungen über Wiederholungen", () => {
    const r = recommendProgression({
      ...base,
      incrementKg: 0,
      history: [s("2026-12-05", [0, 12], [0, 12], [0, 12]), s("2026-12-02", [0, 12], [0, 11], [0, 11])],
    });
    expect(r.kind).toBe("increase_reps");
    expect(r.targets[0].reps).toBe(13);
  });
});

describe("Persönliche Rekorde", () => {
  it("meldet beim allerersten Training keine Rekorde, setzt aber Bestwerte", () => {
    const { events, bests } = detectPersonalRecords([{ weightKg: 80, reps: 8 }], emptyBests());
    expect(events).toHaveLength(0);
    expect(bests.maxWeightKg).toBe(80);
  });
  it("erkennt Gewichts-, e1RM- und Wiederholungsrekorde", () => {
    const prev = detectPersonalRecords([{ weightKg: 80, reps: 8 }], emptyBests()).bests;
    const { events } = detectPersonalRecords([{ weightKg: 85, reps: 6 }, { weightKg: 80, reps: 10 }], prev);
    const types = events.map((e) => e.type).sort();
    expect(types).toEqual(["e1rm", "reps_at_weight", "weight"]);
  });
});

describe("Deload-Bewertung", () => {
  it("empfiehlt Deload bei Leistungsabfall in mehreren Übungen", () => {
    const r = assessFatigue([
      { exerciseId: "a", e1rmSeries: [90, 91, 100, 99, 98] },
      { exerciseId: "b", e1rmSeries: [70, 71, 76, 75, 74] },
      { exerciseId: "c", e1rmSeries: [50, 50, 49, 48, 47] },
    ]);
    expect(r.recommendDeload).toBe(true);
    expect(r.decliningExercises).toEqual(["a", "b"]);
  });
  it("empfiehlt keinen Deload bei stabiler Leistung oder zu wenig Daten", () => {
    expect(assessFatigue([{ exerciseId: "a", e1rmSeries: [100, 99, 98, 97] }]).recommendDeload).toBe(false);
    expect(assessFatigue([{ exerciseId: "a", e1rmSeries: [80, 90] }]).recommendDeload).toBe(false);
  });
});

describe("Hilfen", () => {
  it("bestimmt das Arbeitsgewicht", () => {
    expect(workingWeight(s("x", [60, 10], [80, 8], [80, 8]))).toBe(80);
  });
  it("rundet auf Gewichtsabstufungen", () => {
    expect(roundToIncrement(73.4, 2.5)).toBe(72.5);
    expect(roundToIncrement(21, 2)).toBe(22);
  });
});
