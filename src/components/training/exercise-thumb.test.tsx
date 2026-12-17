import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { ALL_EXERCISES } from "@/lib/domain/exercises/catalog";
import { ExerciseThumb } from "./exercise-thumb";

it("zeigt für jede Katalogübung eine anatomische Markierung", () => {
  for (const exercise of ALL_EXERCISES) {
    const svg = renderToStaticMarkup(<ExerciseThumb exercise={exercise} />);
    expect(svg, exercise.id).toContain("fill-primary");
    if (exercise.primary.length) expect(svg, exercise.id).toContain('class="fill-primary"');
    if (exercise.secondary.some(m => !exercise.primary.includes(m))) {
      expect(svg, exercise.id).toContain("fill-primary/35");
    }
  }
});

it("zeigt ohne Übungsdaten eine neutrale Anatomie", () => {
  expect(renderToStaticMarkup(<ExerciseThumb exercise={null} />)).not.toContain("fill-primary");
});
