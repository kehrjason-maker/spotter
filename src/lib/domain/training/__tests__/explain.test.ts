import { describe, expect, it } from "vitest";
import { explainPlan } from "../explain";

const base = {
  source: "generated",
  split: "upper_lower",
  generatorInput: { primaryGoal: "muscle_gain", sessionMinutes: 50, priorities: ["chest", "shoulders"] },
  rationale: ["Begründung A", "Begründung B"],
  issues: [],
  dayMinutes: [45, 50, 48, 50],
  hasPriorityExercises: true,
  frequencies: [2, 2, 3, 2, 0],
};

describe("explainPlan", () => {
  it("höchstens drei belegte Kernaussagen", () => {
    const e = explainPlan(base);
    expect(e.highlights).toEqual([
      "Brust und Schultern wurden entsprechend deiner Prioritäten stärker berücksichtigt und stehen am Anfang der Einheiten.",
      "Die Einheiten sind auf dein Zeitbudget von 50 Minuten abgestimmt (geschätzt bis 50 Minuten inklusive Aufwärmen).",
      "Oberkörper / Unterkörper für Muskelaufbau: die meisten Muskelgruppen 2× pro Woche.",
    ]);
    expect(e.notes).toEqual([]);
    expect(e.details).toEqual(["Begründung A", "Begründung B"]);
  });

  it("keine Prioritäts- oder Zeitaussage ohne Beleg", () => {
    const e = explainPlan({ ...base, hasPriorityExercises: false, dayMinutes: [70] });
    expect(e.highlights.some((h) => h.includes("Prioritäten"))).toBe(false);
    expect(e.highlights.some((h) => h.includes("Zeitbudget"))).toBe(false);
  });

  it("fasst gleichartige Hinweise zusammen und ordnet sie ein (keine 36 Einzelhinweise)", () => {
    const issues = [
      ...["Bizeps", "Seitliche Schulter"].map((m) => ({ severity: "warning", code: "no_exercise_for_muscle", message: `Für ${m} gibt es mit deinem Equipment und deinen Ausschlüssen keine passende Übung.` })),
      ...["Bizeps", "Seitliche Schulter", "Waden"].map((m) => ({ severity: "warning", code: "muscle_untrained", message: `${m} wird in diesem Plan nicht trainiert.` })),
      ...Array.from({ length: 20 }, (_, i) => ({ severity: "warning", code: "missing_equipment", message: `Übung ${i} benötigt nicht verfügbares Equipment.` })),
      { severity: "warning", code: "limited_by_time", message: "Mit 4 × 50 Minuten ist das Wochenvolumen begrenzt." },
    ];
    const e = explainPlan({ ...base, issues });
    expect(e.notes).toEqual([
      { kind: "unmet", text: "Für Bizeps und Seitliche Schulter gibt es mit deinem Equipment und deinen Ausschlüssen keine passende Übung." },
      { kind: "warning", text: "Ohne direktes Training: Waden." },
      { kind: "warning", text: "20 Übungen benötigen Equipment, das du nicht angegeben hast." },
      { kind: "info", text: "Mit 4 × 50 Minuten ist das Wochenvolumen begrenzt." },
    ]);
  });

  it("eigene und importierte Pläne: keine erfundene Begründung, fehlende Muskeln nur als Information", () => {
    const e = explainPlan({
      ...base,
      source: "imported",
      split: "custom",
      generatorInput: null,
      issues: [{ severity: "warning", code: "muscle_untrained", message: "Waden wird in diesem Plan nicht trainiert." }],
    });
    expect(e.highlights).toEqual(["Übungen, Sätze und Wiederholungen stammen aus dem importierten Plan."]);
    expect(e.notes).toEqual([{ kind: "info", text: "Ohne Übung in diesem Plan: Waden. Das kann bei einem Schwerpunkt gewollt sein." }]);
  });
});
