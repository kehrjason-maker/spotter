import { describe, expect, it } from "vitest";
import { adaptiveEstimate, dailyRecords, weeklyTrendChange, weightTrend, type DailyRecord } from "../adaptive";
import { calorieTarget, estimateEnergy, katchMcArdle, mifflinStJeor, trainingKcalPerDay } from "../energy";
import { macroTargets } from "../macros";
import { amountInGrams, energyFromMacros, isEnergyPlausible, nutrientsForAmount, sumNutrients } from "../nutrients";

describe("Energiebedarf", () => {
  it("berechnet Mifflin-St Jeor korrekt", () => {
    // 10×80 + 6,25×180 − 5×30 + 5 = 1780
    expect(mifflinStJeor({ sex: "male", ageYears: 30, heightCm: 180, weightKg: 80 })).toBe(1780);
    // 10×60 + 6,25×165 − 5×28 − 161 = 1330,25
    expect(mifflinStJeor({ sex: "female", ageYears: 28, heightCm: 165, weightKg: 60 })).toBeCloseTo(1330.25);
    expect(mifflinStJeor({ sex: null, ageYears: 30, heightCm: 180, weightKg: 80 })).toBe(1697);
  });

  it("nutzt Katch-McArdle bei bekanntem Körperfett", () => {
    expect(katchMcArdle(80, 15)).toBeCloseTo(370 + 21.6 * 68);
    const e = estimateEnergy({ sex: "male", ageYears: 30, heightCm: 180, weightKg: 80, bodyFatPct: 15, activityLevel: "light", trainingDaysPerWeek: 4, sessionMinutes: 60 });
    expect(e.bmrMethod).toBe("katch_mcardle");
  });

  it("zählt Aktivität nicht doppelt: Schritte ersetzen die Selbsteinschätzung", () => {
    const common = { sex: "male" as const, ageYears: 30, heightCm: 180, weightKg: 80, trainingDaysPerWeek: 3, sessionMinutes: 60 };
    const self = estimateEnergy({ ...common, activityLevel: "very_active" });
    const steps = estimateEnergy({ ...common, activityLevel: "very_active", avgDailySteps: 4000 });
    expect(steps.dailyLifeSource).toBe("steps");
    expect(steps.tdee).toBeLessThan(self.tdee);
  });

  it("berechnet Trainingsenergie plausibel", () => {
    // 4 MET netto × 80 kg × 1 h × 4 / 7 ≈ 183 kcal/Tag
    expect(Math.round(trainingKcalPerDay(80, 4, 60))).toBe(183);
  });
});

describe("Kalorienziel", () => {
  const base = { tdee: 2600, bmr: 1780, weightKg: 80, ageYears: 30, rate: "moderate" as const };

  it("plant ein moderates Defizit beim Fettabbau", () => {
    const t = calorieTarget({ ...base, goal: "fat_loss" });
    // 0,5 % von 80 kg = 0,4 kg/Woche → 440 kcal/Tag
    expect(t.kcal).toBe(2160);
    expect(t.plannedWeeklyChangeKg).toBeCloseTo(-0.4, 1);
  });

  it("begrenzt aggressive Defizite auf 25 % und nie unter den Grundumsatz", () => {
    const t = calorieTarget({ tdee: 1900, bmr: 1500, weightKg: 120, ageYears: 40, goal: "fat_loss", rate: "fast" });
    expect(t.limited).toBe(true);
    expect(t.kcal).toBeGreaterThanOrEqual(1500);
    expect(t.kcal).toBeGreaterThanOrEqual(1900 * 0.75);
  });

  it("plant für Minderjährige kein Defizit", () => {
    const t = calorieTarget({ ...base, ageYears: 16, goal: "fat_loss" });
    expect(t.kcal).toBe(2600);
    expect(t.notes.join()).toMatch(/unter 18/);
  });

  it("plant einen kleinen Überschuss beim Muskelaufbau", () => {
    const t = calorieTarget({ ...base, goal: "muscle_gain" });
    expect(t.kcal).toBeGreaterThan(2600);
    expect(t.kcal).toBeLessThan(2900);
  });

  it("hält das Gewicht bei Erhaltung", () => {
    expect(calorieTarget({ ...base, goal: "maintenance" }).kcal).toBe(2600);
  });
});

describe("Makros", () => {
  it("liefert Protein im Bereich 1,6–2,2 g/kg und schließt die Energiebilanz", () => {
    const m = macroTargets({ kcal: 2500, weightKg: 80, heightCm: 180, inDeficit: false });
    expect(m.proteinG / 80).toBeGreaterThanOrEqual(1.6);
    expect(m.proteinG / 80).toBeLessThanOrEqual(2.2);
    const kcal = m.proteinG * 4 + m.carbsG * 4 + m.fatG * 9;
    expect(Math.abs(kcal - 2500)).toBeLessThanOrEqual(25);
    expect(m.fatG).toBeGreaterThanOrEqual(80 * 0.6);
  });

  it("erhöht Protein im Defizit", () => {
    const a = macroTargets({ kcal: 2200, weightKg: 80, heightCm: 180, inDeficit: false });
    const b = macroTargets({ kcal: 2200, weightKg: 80, heightCm: 180, inDeficit: true });
    expect(b.proteinG).toBeGreaterThan(a.proteinG);
  });

  it("nutzt bei hohem BMI ein Referenzgewicht", () => {
    const m = macroTargets({ kcal: 2400, weightKg: 130, heightCm: 175, inDeficit: true });
    expect(m.referenceWeightKg).toBeLessThan(80);
    expect(m.proteinG).toBeLessThan(170);
  });
});

describe("Nährwertberechnung", () => {
  const oats = { kcal: 372, proteinG: 13.5, carbsG: 58.7, fatG: 7, fiberG: 10, sugarG: 0.7, saturatedFatG: 1.3, saltG: 0.01 };

  it("rechnet anhand der tatsächlichen Portionsgröße", () => {
    const n = nutrientsForAmount(oats, 60);
    expect(n.kcal).toBe(223);
    expect(n.proteinG).toBe(8.1);
    expect(n.carbsG).toBe(35.2);
  });

  it("interpretiert fehlende Werte nicht als 0", () => {
    const n = nutrientsForAmount({ kcal: 100, proteinG: 5, carbsG: null, fatG: 2 }, 200);
    expect(n.carbsG).toBeNull();
    expect(n.fiberG).toBeNull();
    const sum = sumNutrients([n, nutrientsForAmount(oats, 100)]);
    expect(sum.totals.kcal).toBe(572);
    expect(sum.missing.carbsG).toBe(1);
    expect(sum.missing.kcal).toBe(0);
  });

  it("rechnet Portionseinheiten in Gramm um", () => {
    expect(amountInGrams(2, { unit: "Scheibe", gramsPerUnit: 25, estimated: true })).toBe(50);
    expect(() => amountInGrams(-1, { unit: "g", gramsPerUnit: 1, estimated: false })).toThrow();
  });

  it("prüft die Plausibilität deklarierter Energie", () => {
    expect(energyFromMacros({ proteinG: 10, carbsG: 10, fatG: 10 })).toBe(170);
    expect(isEnergyPlausible({ ...oats })).toBe(true);
    expect(isEnergyPlausible({ ...oats, kcal: 900 })).toBe(false);
    expect(isEnergyPlausible({ ...oats, fatG: null })).toBeNull();
  });
});

describe("Gewichtstrend und adaptive Anpassung", () => {
  function days(n: number, f: (i: number) => Partial<DailyRecord>): DailyRecord[] {
    return Array.from({ length: n }, (_, i) => {
      const d = new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10);
      return { date: d, intakeKcal: null, weightKg: null, ...f(i) };
    });
  }

  it("glättet Schwankungen statt einzelnen Messungen zu folgen", () => {
    const t = weightTrend([
      { date: "2026-11-01", weightKg: 80 },
      { date: "2026-11-02", weightKg: 81.5 },
      { date: "2026-11-03", weightKg: 79.8 },
    ]);
    expect(t[1].trendKg).toBeCloseTo(80.15, 2);
    expect(Math.abs(t[2].trendKg - 80)).toBeLessThan(0.3);
  });

  it("berechnet die Trendänderung pro Woche", () => {
    const pts = weightTrend(days(28, (i) => ({ weightKg: 80 - i * 0.05 })).map((r) => ({ date: r.date, weightKg: r.weightKg! })));
    const w = weeklyTrendChange(pts, 14)!;
    expect(w).toBeLessThan(0);
    expect(w).toBeGreaterThan(-0.4);
  });

  it("verweigert Anpassungen bei unvollständigen Daten mit Begründung", () => {
    const recs = days(20, (i) => ({ intakeKcal: i % 2 ? 2200 : null, weightKg: i % 5 === 0 ? 80 : null }));
    const r = adaptiveEstimate({ records: recs, currentTargetKcal: 2200, priorTdee: 2600, plannedWeeklyChangeKg: -0.4, bmr: 1780 }, "2026-11-20");
    expect(r.status).toBe("insufficient_data");
    expect(r.reasons.length).toBeGreaterThanOrEqual(2);
    expect(r.suggestedTargetKcal).toBeNull();
  });

  it("schätzt den Verbrauch aus Aufnahme und Trend und begrenzt die Änderung", () => {
    // Nutzer isst 2200 kcal, nimmt aber nicht ab → Verbrauch ~2200, Ziel sinkt (max. 250 kcal)
    const recs = days(28, () => ({ intakeKcal: 2200, weightKg: 80 }));
    const r = adaptiveEstimate({ records: recs, currentTargetKcal: 2200, priorTdee: 2600, plannedWeeklyChangeKg: -0.4, bmr: 1780 }, "2026-11-28");
    expect(r.status).toBe("ok");
    expect(r.estimatedTdee).toBeLessThan(2600);
    expect(r.change).toBeLessThan(0);
    expect(Math.abs(r.change!)).toBeLessThanOrEqual(250);
    expect(r.requiresConfirmation).toBe(true);
    expect(r.suggestedTargetKcal).toBeGreaterThanOrEqual(1780);
  });

  it("schlägt keine Änderung vor, wenn der Trend dem Plan entspricht", () => {
    // 2160 kcal, Abnahme 0,4 kg/Woche → Verbrauch ≈ 2600
    const recs = days(28, (i) => ({ intakeKcal: 2160, weightKg: 80 - (0.4 / 7) * i }));
    const r = adaptiveEstimate({ records: recs, currentTargetKcal: 2160, priorTdee: 2600, plannedWeeklyChangeKg: -0.4, bmr: 1780 }, "2026-11-28");
    expect(r.status).toBe("ok");
    expect(Math.abs(r.change!)).toBeLessThan(100);
    expect(r.requiresConfirmation).toBe(false);
  });

  it("begrenzt das Defizit auf 25 % des geschätzten Verbrauchs", () => {
    // Verbrauch ≈ 1800 (stabiles Gewicht bei 1800 kcal), Ziel 1400, Plan −1 kg/Woche, Grundumsatz niedrig
    const recs = days(28, () => ({ intakeKcal: 1800, weightKg: 70 }));
    const r = adaptiveEstimate({ records: recs, currentTargetKcal: 1400, priorTdee: 1800, plannedWeeklyChangeKg: -1, bmr: 1100 }, "2026-11-28");
    expect(r.status).toBe("ok");
    expect(r.suggestedTargetKcal).toBe(1350); // 1800 × 0,75
    expect(r.limits.join(" ")).toMatch(/25 %/);
  });

  it("geht nie unter den Grundumsatz", () => {
    const recs = days(28, () => ({ intakeKcal: 1800, weightKg: 70 }));
    const r = adaptiveEstimate({ records: recs, currentTargetKcal: 1600, priorTdee: 1800, plannedWeeklyChangeKg: -1, bmr: 1500 }, "2026-11-28");
    expect(r.suggestedTargetKcal).toBe(1500);
    expect(r.limits.join(" ")).toMatch(/Grundumsatz/);
  });
});

describe("dailyRecords", () => {
  it("wertet nur vollständig erfasste Tage aus", () => {
    const recs = dailyRecords(
      ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04"],
      [
        { date: "2026-11-01", kcal: 1200 },
        { date: "2026-11-01", kcal: 900 },
        { date: "2026-11-02", kcal: 800 }, // unter 60 % von 2000
        { date: "2026-11-03", kcal: 1500 },
        { date: "2026-11-03", kcal: null }, // Eintrag ohne Kalorien
      ],
      [{ date: "2026-11-02", weightKg: 80.2 }],
      2000,
    );
    expect(recs.map((r) => r.intakeKcal)).toEqual([2100, null, null, null]);
    expect(recs[1].weightKg).toBe(80.2);
    expect(recs[0].weightKg).toBeNull();
  });
});
