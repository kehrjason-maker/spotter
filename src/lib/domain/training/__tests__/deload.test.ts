import { describe, expect, it } from "vitest";
import { activeDeload, deloadPlan, deloadRecommendation, deloadSets, deloadTemplate, endDeloadEarly, newDeloadWeek } from "../deload";
import type { WorkoutTemplate } from "@/lib/domain/workout/session";

describe("Entlastungswoche", () => {
  it("dauert sieben Kalendertage ab heute und gilt nur in diesem Zeitraum", () => {
    const w = newDeloadWeek("2026-12-16");
    expect(w).toEqual({ startsOn: "2026-12-16", endsOn: "2026-12-22" });
    expect(activeDeload([w], "2026-12-16")).toBe(w);
    expect(activeDeload([w], "2026-12-22")).toBe(w);
    expect(activeDeload([w], "2026-12-23")).toBeNull();
    expect(activeDeload([w], "2026-12-15")).toBeNull();
  });

  it("vorzeitig beenden: endet gestern, am Starttag wird sie ganz entfernt", () => {
    const w = newDeloadWeek("2026-12-16");
    expect(endDeloadEarly(w, "2026-12-19")).toEqual({ startsOn: "2026-12-16", endsOn: "2026-12-18" });
    expect(endDeloadEarly(w, "2026-12-16")).toBeNull();
  });

  it("halbiert Sätze (aufgerundet, mindestens 1) und erhöht die Reserve um 2 (höchstens 4)", () => {
    expect([1, 2, 3, 4, 5].map(deloadSets)).toEqual([1, 1, 2, 2, 3]);
    expect(deloadPlan({ sets: 4, repMin: 6, repMax: 10, targetRir: 2, restSeconds: 120 })).toEqual({ sets: 2, repMin: 6, repMax: 10, targetRir: 4, restSeconds: 120 });
    expect(deloadPlan({ sets: 3, repMin: 8, repMax: 12, targetRir: 3, restSeconds: 90 }).targetRir).toBe(4);
    expect(deloadPlan({ sets: 3, repMin: 8, repMax: 12, targetRir: null, restSeconds: 90 }).targetRir).toBe(4);
  });

  it("Vorgabe: gleiches Gewicht wie zuletzt, 2 Wiederholungen weniger; ohne Verlauf keine Vorgabe", () => {
    const rec = deloadRecommendation(
      [
        { weightKg: 100, reps: 8, type: "working" },
        { weightKg: 100, reps: 7, type: "working" },
        { weightKg: 60, reps: 15, type: "warmup" },
      ],
      2,
    );
    expect(rec?.kind).toBe("deload");
    expect(rec?.targets).toEqual([
      { weightKg: 100, reps: 6 },
      { weightKg: 100, reps: 5 },
    ]);
    expect(deloadRecommendation([], 2)).toBeNull();
    expect(deloadRecommendation([{ weightKg: null, reps: 10 }], 1)).toBeNull();
    expect(deloadRecommendation([{ weightKg: 20, reps: 1 }], 1)?.targets).toEqual([{ weightKg: 20, reps: 1 }]);
  });

  it("Vorlage: geplante Übungen entlastet, offene Steigerung ruht, zusätzliche Übungen unverändert", () => {
    const t: WorkoutTemplate = {
      name: "Oberkörper",
      planVersionId: "v",
      trainingDayId: "d",
      scheduledDate: "2026-12-16",
      exercises: [
        {
          exerciseId: "barbell_bench_press",
          plannedExerciseId: "pe1",
          plan: { sets: 4, repMin: 6, repMax: 10, targetRir: 2, restSeconds: 150 },
          warmupSets: 2,
          previous: [{ weightKg: 80, reps: 9 }],
          recommendation: { id: "r1", kind: "increase_weight", reason: "…", targets: [{ weightKg: 82.5, reps: 6 }] },
        },
        { exerciseId: "cable_curl", plannedExerciseId: null, plan: null, warmupSets: 0, previous: [], recommendation: null },
      ],
    };
    const d = deloadTemplate(t);
    expect(d.exercises[0].plan).toMatchObject({ sets: 2, targetRir: 4 });
    expect(d.exercises[0].warmupSets).toBe(2);
    expect(d.exercises[0].recommendation?.targets).toEqual([
      { weightKg: 80, reps: 7 },
      { weightKg: 80, reps: 7 },
    ]);
    expect(d.exercises[1]).toBe(t.exercises[1]);
  });
});
