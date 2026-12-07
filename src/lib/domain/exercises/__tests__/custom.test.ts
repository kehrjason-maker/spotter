import { describe, expect, it } from "vitest";
import { customExerciseInput, customRowToExercise, defaultIncrement, isCustomId } from "../custom";

describe("Eigene Übungen", () => {
  it("prüft Pflichtangaben mit verständlichen Meldungen", () => {
    const r = customExerciseInput.safeParse({ nameDe: "x", primary: [], equipment: [] });
    expect(r.success).toBe(false);
    expect(r.error?.issues.map((i) => i.message)).toContain("Bitte mindestens 2 Zeichen");
    const ok = customExerciseInput.parse({ nameDe: "  Brustpresse Gym80 ", primary: ["chest"], equipment: ["machine"] });
    expect(ok).toMatchObject({ nameDe: "Brustpresse Gym80", pattern: "other", loadMode: "load", unilateral: false, note: null });
  });

  it("lehnt unbekannte Muskeln und Ausstattung ab", () => {
    expect(customExerciseInput.safeParse({ nameDe: "Test", primary: ["neck"], equipment: ["machine"] }).success).toBe(false);
    expect(customExerciseInput.safeParse({ nameDe: "Test", primary: ["chest"], equipment: ["spaceship"] }).success).toBe(false);
  });

  it("bildet Datenbankzeilen ohne erfundene Angaben ab", () => {
    const ex = customRowToExercise({
      id: "custom_abc",
      name_de: "Wadenmaschine alt",
      equipment: ["machine"],
      pattern: "calf_raise",
      mechanics: "isolation",
      category: "strength",
      instructions_de: null,
      load_increment_kg: "2.50",
      load_mode: "time",
      unilateral: true,
      archived_at: "2026-12-07T00:00:00Z",
      exercise_muscles: [
        { muscle_id: "calves", role: "primary" },
        { muscle_id: "neck", role: "secondary" },
      ],
    });
    expect(ex).toMatchObject({ id: "custom_abc", primary: ["calves"], secondary: [], loadIncrementKg: 2.5, loadMode: "time", unilateral: true, archived: true, source: "custom", instructionsDe: null });
    expect(ex.commonMistakesDe).toEqual([]);
  });

  it("wählt eine passende kleinste Steigerung", () => {
    expect(defaultIncrement(["dumbbell"], "load")).toBe(2);
    expect(defaultIncrement(["machine"], "load")).toBe(2.5);
    expect(defaultIncrement(["bodyweight"], "time")).toBe(0);
    expect(isCustomId("custom_x")).toBe(true);
    expect(isCustomId("bench_press")).toBe(false);
  });
});
