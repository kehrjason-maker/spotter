import { describe, expect, it } from "vitest";
import {
  assessFatigue,
  detectPersonalRecords,
  emptyBests,
  estimateOneRepMax,
  analyzeTrend,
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
    // Ohne RIR-Angaben: eine einzelne Einheit am oberen Ende wird erst bestätigt.
    const single = recommendProgression({ ...base, history: [s("2026-12-05", [80, 12], [80, 12], [80, 12])] });
    expect(single.kind).toBe("hold");
    // Mit RIR im Zielbereich reicht eine Einheit (Double Progression mit RIR-Prüfung).
    const singleRir = recommendProgression({ ...base, history: [s("2026-12-05", [80, 12, 2], [80, 12, 2], [80, 12, 2])] });
    expect(singleRir.kind).toBe("increase_weight");
    expect(singleRir.reason).toMatch(/RIR 2/);
    // RIR knapp unter Ziel (1 statt 2): noch bestätigen
    const tight = recommendProgression({ ...base, history: [s("2026-12-05", [80, 12, 1], [80, 12, 1], [80, 12, 1])] });
    expect(tight.kind).toBe("hold");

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

describe("analyzeTrend – Plateau, Ausreißer, Abfall", () => {
  const sess = (date: string, w: number, r: number) => s(date, [w, r, 2], [w, r, 2]);
  it("zu wenige Daten", () => {
    expect(analyzeTrend([sess("2026-12-05", 80, 8), sess("2026-12-02", 80, 8)]).state).toBe("insufficient_data");
  });
  it("Fortschritt bei neuer Bestleistung", () => {
    expect(analyzeTrend([sess("5", 82.5, 8), sess("4", 80, 9), sess("3", 80, 8)]).state).toBe("progressing");
  });
  it("normale Schwankung (±3 %)", () => {
    expect(analyzeTrend([sess("5", 80, 8), sess("4", 80, 9), sess("3", 80, 8)]).state).toBe("fluctuation");
  });
  it("einzelne schwache Einheit ist kein Trend", () => {
    expect(analyzeTrend([sess("5", 80, 5), sess("4", 80, 9), sess("3", 80, 9)]).state).toBe("bad_day");
  });
  it("wiederholter Abfall", () => {
    expect(analyzeTrend([sess("6", 80, 5), sess("5", 80, 6), sess("4", 80, 9), sess("3", 80, 9)]).state).toBe("declining");
  });
  it("Stagnation erst nach mehreren Einheiten ohne Bestleistung", () => {
    const h = [sess("7", 80, 9), sess("6", 80, 8), sess("5", 80, 9), sess("4", 80, 8), sess("3", 80, 9)];
    expect(analyzeTrend(h).state).toBe("stagnation");
    const r = recommendProgression({ ...base, history: h });
    expect(r.trend?.state).toBe("stagnation");
    // Keine automatische Volumensteigerung bei Stagnation
    expect(r.targets).toHaveLength(base.targetSets);
    expect(r.reason).toMatch(/nicht automatisch/);
  });
  it("Back-off- und Drop-Sätze verzerren den Verlauf nicht", () => {
    const withBackoff = (d: string, top: number): SessionPerformance => ({
      date: d,
      sets: [
        { weightKg: top, reps: 5, rir: 2, type: "top" },
        { weightKg: 60, reps: 12, rir: 2, type: "backoff" },
      ],
    });
    expect(analyzeTrend([withBackoff("5", 105), withBackoff("4", 100), withBackoff("3", 100)]).state).toBe("progressing");
  });
});

describe("Startgewicht klar unpassend (Engine 1.2.0)", () => {
  const lateral = { repMin: 12, repMax: 20, targetRir: 1, targetSets: 4, incrementKg: 1 };

  it("senkt nach der ersten Einheit weit unter dem Bereich über das 1RM statt zu halten", () => {
    // Fall aus dem Fokus-Audit: Seitheben 12–20, geschafft nur 8 Wiederholungen
    const r = recommendProgression({ ...lateral, history: [s("2026-12-07", [14, 8], [14, 8], [14, 8], [14, 8])] });
    expect(r.kind).toBe("reduce_weight");
    // 14 × (1 + 8/30) = 17,7 → für 16 Wdh. + 1 RIR: 17,7 / (1 + 17/30) = 11,3 → abgerundet 11
    expect(r.targets[0]).toEqual({ weightKg: 11, reps: 16 });
    expect(r.reason).toMatch(/deutlich unter dem Zielbereich 12–20/);
  });

  it("senkt bei bekanntem Gewicht nach einem einzelnen schlechten Tag nicht", () => {
    const r = recommendProgression({
      ...lateral,
      history: [s("2026-12-07", [14, 8], [14, 8], [14, 8], [14, 8]), s("2026-12-04", [14, 14], [14, 13], [14, 13], [14, 12])],
    });
    expect(r.kind).not.toBe("reduce_weight");
  });

  it("steigert bei weit über dem Bereich sofort passend statt nur um eine Stufe", () => {
    const r = recommendProgression({ ...base, history: [s("2026-12-07", [40, 20], [40, 18], [40, 17])] });
    expect(r.kind).toBe("increase_weight");
    // niedrigstes 1RM: 40 × (1 + 15/30) = 60 (Wdh. auf 15 gedeckelt) → 10 Wdh. + 2 RIR: 60 / 1,4 = 42,9 → 42,5
    expect(r.targets[0]).toEqual({ weightKg: 42.5, reps: 10 });
    expect(r.reason).toMatch(/deutlich über dem Zielbereich 8–12/);
  });

  it("steigert mindestens um eine Stufe", () => {
    const r = recommendProgression({ ...base, history: [s("2026-12-07", [40, 15], [40, 15], [40, 15])] });
    expect(r.kind).toBe("increase_weight");
    expect(r.targets[0].weightKg).toBeGreaterThanOrEqual(42.5);
  });

  it("bleibt bei knapp außerhalb des Bereichs bei der bisherigen Logik", () => {
    expect(recommendProgression({ ...base, history: [s("2026-12-07", [40, 7], [40, 7], [40, 6])] }).kind).toBe("hold");
    expect(recommendProgression({ ...base, history: [s("2026-12-07", [40, 14], [40, 13], [40, 12])] }).kind).not.toBe("reduce_weight");
  });

  it("lässt Körpergewichtsübungen unberührt", () => {
    const r = recommendProgression({ ...base, incrementKg: 0, history: [s("2026-12-07", [0, 20], [0, 20], [0, 20])] });
    expect(r.kind).toBe("increase_reps");
  });
});

describe("Ungültige Satzwerte", () => {
  it("eine ungültige RIR-Angabe (99) gilt als unbekannt und begründet keine Steigerung mit „viel Reserve“", () => {
    const r = recommendProgression({ ...base, history: [s("2026-12-10", [40.5, 12, 99], [40.5, 12, 99], [40.5, 12, 99])] });
    expect(r.flags).not.toContain("too_light");
    expect(r.reason).not.toMatch(/viel Reserve/);
    expect(r.kind).not.toBe("increase_weight");
  });

  it("Sätze mit negativem Gewicht oder halben Wiederholungen fließen nicht ein", () => {
    const r = recommendProgression({ ...base, history: [s("2026-12-10", [-40, 10, 2], [40, 1.5, 2])] });
    expect(r.kind).toBe("first_session");
    expect(r.basedOnSessions).toBe(0);
  });

  it("gültige Sätze einer Einheit bleiben erhalten, wenn einzelne ungültig sind", () => {
    const valid = recommendProgression({ ...base, history: [s("2026-12-10", [40.5, 12, 4], [40.5, 12, 4], [40.5, 12, 4])] });
    const mixed = recommendProgression({ ...base, history: [s("2026-12-10", [40.5, 12, 4], [40.5, 12, 4], [40.5, 12, 4], [-40, 12, 99])] });
    expect(mixed.kind).toBe(valid.kind);
    expect(mixed.targets).toEqual(valid.targets);
  });
});

describe("repStepDe: Begründung passt zur Vorbelegung", () => {
  it("alle Sätze gleich: nur Satz 1 steigt", async () => {
    const { repStepDe, repProgression } = await import("../engine");
    const t = repProgression([8, 8, 8, 8], 4, 10);
    expect(repStepDe([8, 8, 8, 8], t)).toBe("schaffe 9/8/8/8 Wiederholungen (eine mehr in Satz 1)");
  });
  it("schwächere Sätze werden angeglichen", async () => {
    const { repStepDe, repProgression } = await import("../engine");
    const t = repProgression([10, 8, 7], 3, 12);
    expect(repStepDe([10, 8, 7], t)).toBe("schaffe 10/9/8 Wiederholungen (eine mehr in Satz 2 und 3)");
  });
});
