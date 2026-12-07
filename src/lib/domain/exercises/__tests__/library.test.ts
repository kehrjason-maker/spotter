import { describe, expect, it } from "vitest";
import { ALL_EXERCISES, EXERCISES, getExercise } from "../catalog";
import { FEDB_TO_CORE, LIBRARY_EXERCISES } from "../library-data";
import { searchExercises } from "../search";
import { EQUIPMENT } from "../types";
import { MUSCLES } from "../../muscles";

describe("Übungsbibliothek (Free Exercise DB, gemeinfrei)", () => {
  it("umfasst zusammen mit dem Kernkatalog über 800 Übungen mit eindeutigen IDs", () => {
    expect(ALL_EXERCISES.length).toBeGreaterThanOrEqual(800);
    expect(new Set(ALL_EXERCISES.map((e) => e.id)).size).toBe(ALL_EXERCISES.length);
  });

  it("lässt bestehende IDs unverändert und bildet Dubletten auf sie ab", () => {
    for (const core of Object.values(FEDB_TO_CORE)) expect(EXERCISES.some((e) => e.id === core), core).toBe(true);
    expect(getExercise("barbell_bench_press")?.source).toBeUndefined();
    expect(LIBRARY_EXERCISES.some((e) => e.nameEn === "Barbell Bench Press - Medium Grip")).toBe(false);
  });

  it("hat nur gültige Muskeln, Ausstattung und einen deutschen Namen", () => {
    const muscles = new Set<string>(MUSCLES);
    const equipment = new Set<string>(EQUIPMENT);
    for (const e of LIBRARY_EXERCISES) {
      expect(e.nameDe.trim(), e.id).not.toBe("");
      expect(e.equipment.length, e.id).toBeGreaterThan(0);
      for (const m of [...e.primary, ...e.secondary]) expect(muscles.has(m), `${e.id}: ${m}`).toBe(true);
      for (const q of e.equipment) expect(equipment.has(q), `${e.id}: ${q}`).toBe(true);
      expect(e.instructionsDe, e.id).toBeNull(); // keine erfundene Übersetzung
    }
  });

  it("ordnet typische Übungen dem richtigen Bewegungsmuster zu", () => {
    const byEn = (n: string) => LIBRARY_EXERCISES.find((e) => e.nameEn === n)!;
    expect(byEn("Front Barbell Squat").pattern).toBe("squat");
    expect(byEn("Sumo Deadlift").pattern).toBe("hinge");
    expect(byEn("Chin-Up").pattern).toBe("vertical_pull");
    expect(byEn("Smith Machine Bent Over Row").pattern).toBe("horizontal_pull");
    expect(byEn("Upright Barbell Row").pattern).toBe("shoulder_abduction");
    expect(byEn("Arnold Dumbbell Press").pattern).toBe("vertical_push");
    expect(byEn("Tricep Dumbbell Kickback").pattern).toBe("elbow_extension");
    expect(byEn("Drag Curl").pattern).toBe("elbow_flexion");
    expect(byEn("Dumbbell Step Ups").pattern).toBe("lunge");
    expect(byEn("Plank" as string)).toBeUndefined(); // Dublette des Kernkatalogs
    expect(byEn("Side Bridge").loadMode).toBe("time");
    expect(byEn("Band Assisted Pull-Up").loadMode).toBe("assisted");
    expect(byEn("Smith Machine Squat" as string)).toBeUndefined();
  });

  it("Suche findet Bibliotheksübungen, gepflegte Kernübungen stehen bei gleichem Treffer vorne", () => {
    expect(searchExercises("Frontkniebeuge")[0].nameEn).toBe("Front Barbell Squat");
    expect(searchExercises("Bankdrücken")[0].id).toBe("barbell_bench_press");
    expect(searchExercises("Kniebeuge").slice(0, 3).some((e) => e.id === "back_squat")).toBe(true);
    expect(searchExercises("Zottman").some((e) => e.nameEn === "Zottman Curl")).toBe(true);
  });

  it("der Plan-Generator nutzt nur den gepflegten Kernkatalog", () => {
    expect(EXERCISES.every((e) => !e.source && e.instructionsDe)).toBe(true);
  });
});
