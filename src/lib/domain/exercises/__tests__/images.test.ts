import { createHash } from "node:crypto";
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
    expect(dup).toBeDefined();
    if (!dup) return;
    expect(exerciseImage(getExercise(dup[0]))?.full).toBe(exerciseImage(getExercise(dup[1]))?.full);
  });

  it("Pfad enthält die Version (kein veralteter Cache)", () => {
    expect(exerciseImage({ id: EXERCISE_IMAGE_IDS[0] })?.full).toMatch(/^\/exercises\/v\d+\//);
  });
});

// Unabhängig von der Laufzeit-Zuordnung, niemals beim Build neu erzeugen.
it("prüft die freigegebenen Originale und ihre Zuordnung", () => {
  const approved: Record<string, string> = JSON.parse(fs.readFileSync("data/exercise-images/approved.json", "utf8"));
  expect(Object.keys(approved).length).toBeGreaterThanOrEqual(1951);
  expect([...EXERCISE_IMAGE_IDS].sort()).toEqual(ALL_EXERCISES.map((e) => e.id).sort());
  for (const ex of ALL_EXERCISES) {
    const full = `/exercises/v1/${ex.id}.webp`;
    const thumb = `/exercises/v1/thumb/${ex.id}.webp`;
    expect(exerciseImage(ex)).toMatchObject({ full, thumb, paired: ["barbell_bench_press", "pull_up"].includes(ex.id) });
    expect(approved["public" + full]).toBeDefined();
    expect(approved["public" + thumb]).toBeDefined();
  }
  for (const [file, hash] of Object.entries(approved)) {
    expect(createHash("sha256").update(fs.readFileSync(file)).digest("hex"), file).toBe(hash);
  }
});
