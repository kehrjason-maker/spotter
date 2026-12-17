import { existsSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { ALL_EXERCISES, getExercise } from "@/lib/domain/exercises/catalog";
import { ExerciseThumb, exerciseImage } from "./exercise-thumb";
import movements from "./movement-images.json";

it("zeigt für jede Katalogübung ein vorhandenes Anatomiebild", () => {
  for (const exercise of ALL_EXERCISES) {
    const { name } = exerciseImage(exercise);
    expect(name, exercise.id).not.toBe("neutral");
    expect(existsSync(`public/anatomy/${name}.webp`), exercise.id).toBe(true);
    const html = renderToStaticMarkup(<ExerciseThumb exercise={exercise} />);
    expect(html, exercise.id).toContain(`/anatomy/${name}.webp`);
  }
});

it("ordnet Bewegungsbilder ihren jeweiligen Übungen zu", () => {
  for (const id of movements) {
    expect(exerciseImage(getExercise(id))).toEqual({ name: id, movement: true });
  }
  expect(exerciseImage(getExercise("dumbbell_curl")).name).toBe("dumbbell_curl");
  expect(exerciseImage(null)).toEqual({ name: "neutral", movement: false });
});

it("hat für alle Spotter-Übungen eine Bewegungsansicht", () => {
  for (const exercise of ALL_EXERCISES.filter(e => !e.source || e.source === "spotter-gym")) {
    expect(exerciseImage(exercise).movement, exercise.id).toBe(true);
  }
});
