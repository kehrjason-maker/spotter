import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ALL_EXERCISES, getExercise } from "../catalog";
import { EXERCISE_IMAGE_IDS } from "../image-ids";
import { exerciseImage } from "../images";
import { SUPERSEDED_BY } from "../duplicates";

describe("Übungsbilder", () => {
  it("jede Bild-ID gehört zu einer Übung, und beide Dateien existieren", () => {
    for (const id of EXERCISE_IMAGE_IDS) {
      expect(getExercise(id), id).toBeDefined();
      const img = exerciseImage(getExercise(id))!;
      expect(fs.existsSync(path.join("public", img.full)), img.full).toBe(true);
      expect(fs.existsSync(path.join("public", img.thumb)), img.thumb).toBe(true);
    }
  });

  it("Bilder bleiben klein (Vorschau < 30 KB, groß < 150 KB)", () => {
    for (const id of EXERCISE_IMAGE_IDS) {
      const img = exerciseImage(getExercise(id))!;
      expect(fs.statSync(path.join("public", img.thumb)).size, img.thumb).toBeLessThan(30_000);
      expect(fs.statSync(path.join("public", img.full)).size, img.full).toBeLessThan(150_000);
    }
  });

  it("Übungen ohne Bild bekommen null (Piktogramm bleibt)", () => {
    const without = ALL_EXERCISES.find((e) => !EXERCISE_IMAGE_IDS.includes(e.id) && !e.supersededBy);
    expect(exerciseImage(without)).toBeNull();
    expect(exerciseImage(undefined)).toBeNull();
    expect(exerciseImage({ id: "custom_123" })).toBeNull();
  });

  it("Dubletten zeigen das Bild der kanonischen Übung", () => {
    const dup = Object.entries(SUPERSEDED_BY).find(([, c]) => EXERCISE_IMAGE_IDS.includes(c));
    if (!dup) return;
    expect(exerciseImage(getExercise(dup[0]))?.full).toBe(exerciseImage(getExercise(dup[1]))?.full);
  });

  it("Pfad enthält die Version (kein veralteter Cache)", () => {
    expect(exerciseImage({ id: EXERCISE_IMAGE_IDS[0] })?.full).toMatch(/^\/exercises\/v\d+\//);
  });
});
