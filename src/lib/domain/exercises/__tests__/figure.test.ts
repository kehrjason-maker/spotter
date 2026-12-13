import { describe, expect, it } from "vitest";
import { ALL_EXERCISES, getExercise } from "../catalog";
import { exerciseFigure, FIGURE_POSES, highlightedSegments, implementOf } from "../figure";
import { POSES } from "@/components/training/exercise-figure-poses";
import type { Exercise } from "../types";

const ex = (id: string) => getExercise(id) as Exercise;

describe("Übungsbild (Piktogramm)", () => {
  it("hat für jede Haltung eine Zeichnung und für jede Übung des Katalogs ein Bild", () => {
    for (const p of FIGURE_POSES) expect(POSES[p], p).toBeDefined();
    for (const e of ALL_EXERCISES) expect(FIGURE_POSES, e.id).toContain(exerciseFigure(e).pose);
  });

  it("wählt die Haltung nach Bewegungsmuster und Ausstattung", () => {
    expect(exerciseFigure(ex("barbell_bench_press"))).toMatchObject({ pose: "bench_press", implement: "barbell", placeholder: false });
    expect(exerciseFigure(ex("push_up")).pose).toBe("push_up");
    const squat = ALL_EXERCISES.find((e) => e.pattern === "squat" && e.equipment.includes("barbell"))!;
    expect(exerciseFigure(squat)).toMatchObject({ pose: "squat", implement: "barbell" });
    const pulldown = ALL_EXERCISES.find((e) => e.pattern === "vertical_pull" && e.equipment.includes("cable"))!;
    expect(exerciseFigure(pulldown)).toMatchObject({ pose: "pull_up", implement: "cable" });
  });

  it("hebt die Körperteile der Hauptmuskeln hervor", () => {
    expect(highlightedSegments(["chest", "triceps", "lats"])).toEqual(["torso", "upper_arm"]);
    expect(highlightedSegments(["quads", "calves"])).toEqual(["thigh", "shin"]);
    expect(highlightedSegments([])).toEqual([]);
  });

  it("zeigt bei Übungen ohne Bewegungsmuster einen Platzhalter nach Muskelgruppe", () => {
    const own: Exercise = { ...ex("barbell_bench_press"), id: "custom-1", source: "custom", pattern: "other", primary: ["biceps"], equipment: ["machine"] };
    expect(exerciseFigure(own)).toEqual({ pose: "muscles", implement: null, highlight: ["upper_arm"], placeholder: true });
    expect(exerciseFigure(undefined)).toEqual({ pose: "muscles", implement: null, highlight: [], placeholder: true });
  });

  it("zeigt Geräte nur, wenn sie zur Haltung passen", () => {
    expect(implementOf(["ez_bar"])).toBe("barbell");
    expect(implementOf(["cable", "bench"])).toBe("cable");
    expect(implementOf(["machine"])).toBeNull();
    const stretch = ALL_EXERCISES.find((e) => e.pattern === "mobility" && e.equipment.includes("band"));
    if (stretch) expect(exerciseFigure(stretch).implement).toBeNull();
  });
});
