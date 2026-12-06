import { describe, expect, it } from "vitest";
import { applyPlanChanges, detectPlanChanges, type PlanDayExercise, type TrainedExercise } from "../adopt";

const pe = (id: string, exerciseId: string, extra: Partial<PlanDayExercise> = {}): PlanDayExercise => ({
  id, exerciseId, sets: 3, repMin: 6, repMax: 10, targetRir: 2, restSeconds: 120, warmupSets: 0, supersetGroup: null, targetMuscle: "chest", isPriority: false, notes: null, ...extra,
});
const tr = (exerciseId: string, plannedExerciseId: string | null, workingSets = 3, supersetGroup: string | null = null): TrainedExercise => ({ exerciseId, plannedExerciseId, workingSets, supersetGroup });

const plan = [pe("p1", "barbell_bench_press"), pe("p2", "lat_pulldown"), pe("p3", "back_squat")];
let n = 0;
const id = () => `g${++n}`;

describe("detectPlanChanges", () => {
  it("keine Änderungen, wenn das Training dem Plan entspricht (übersprungen zählt nicht als entfernt)", () => {
    expect(detectPlanChanges(plan, [tr("barbell_bench_press", "p1"), tr("lat_pulldown", "p2"), tr("back_squat", "p3", 0)])).toEqual([]);
  });

  it("erkennt Ersetzen, Entfernen, Hinzufügen, Satzzahl, Reihenfolge und Supersätze", () => {
    const trained = [tr("lat_pulldown", "p2", 3, "s"), tr("dumbbell_bench_press", "p1", 4, "s"), tr("plank", null, 2)];
    const keys = detectPlanChanges(plan, trained).map((c) => c.key);
    expect(keys).toEqual(["replace:p1", "sets:p1", "remove:p3", "add:2", "order", "supersets"]);
    const texts = detectPlanChanges(plan, trained).map((c) => c.text);
    expect(texts[0]).toBe("Bankdrücken (Langhantel) durch Kurzhantel-Bankdrücken ersetzen");
    expect(texts[1]).toContain("3 → 4 Sätze");
  });
});

describe("applyPlanChanges", () => {
  const trained = [tr("lat_pulldown", "p2", 3, "s"), tr("dumbbell_bench_press", "p1", 4, "s"), tr("plank", null, 2)];

  it("übernimmt nur ausgewählte Änderungen", () => {
    const out = applyPlanChanges(plan, trained, new Set(["replace:p1"]), id);
    expect(out.map((e) => [e.exerciseId, e.sets, e.fromPlannedId])).toEqual([
      ["dumbbell_bench_press", 3, "p1"],
      ["lat_pulldown", 3, "p2"],
      ["back_squat", 3, "p3"],
    ]);
  });

  it("alles übernehmen ergibt den Ablauf des Trainings", () => {
    const all = new Set(detectPlanChanges(plan, trained).map((c) => c.key));
    const out = applyPlanChanges(plan, trained, all, id);
    expect(out.map((e) => [e.exerciseId, e.sets])).toEqual([
      ["lat_pulldown", 3],
      ["dumbbell_bench_press", 4],
      ["plank", 2],
    ]);
    expect(out[0].supersetGroup).toBeTruthy();
    expect(out[0].supersetGroup).toBe(out[1].supersetGroup);
    expect(out[2].supersetGroup).toBeNull();
    expect(out[2].fromPlannedId).toBeNull();
    // Nach dem Übernehmen gibt es keine Unterschiede mehr
    const again = out.map((e, i) => ({ ...e, id: `n${i}` }));
    const trainedNew = trained.map((t, i) => ({ ...t, plannedExerciseId: `n${i}`, supersetGroup: t.supersetGroup ? out[0].supersetGroup : null }));
    expect(detectPlanChanges(again, trainedNew)).toEqual([]);
  });

  it("hinzugefügte Übung landet hinter der im Training vorangehenden", () => {
    const t = [tr("barbell_bench_press", "p1"), tr("cable_curl", null, 3), tr("lat_pulldown", "p2"), tr("back_squat", "p3")];
    const out = applyPlanChanges(plan, t, new Set(["add:1"]), id);
    expect(out.map((e) => e.exerciseId)).toEqual(["barbell_bench_press", "cable_curl", "lat_pulldown", "back_squat"]);
  });

  it("unbekannte oder veraltete Schlüssel werden ignoriert", () => {
    const out = applyPlanChanges(plan, [tr("barbell_bench_press", "p1"), tr("lat_pulldown", "p2"), tr("back_squat", "p3")], new Set(["remove:p1", "order"]), id);
    expect(out.map((e) => e.exerciseId)).toEqual(["barbell_bench_press", "lat_pulldown", "back_squat"]);
  });

  it("Supersatz im Plan bleibt, wenn Supersätze nicht übernommen werden", () => {
    const p = [pe("p1", "barbell_bench_press", { supersetGroup: "x" }), pe("p2", "lat_pulldown", { supersetGroup: "x" })];
    const out = applyPlanChanges(p, [tr("barbell_bench_press", "p1", 4), tr("lat_pulldown", "p2")], new Set(["sets:p1"]), id);
    expect(out.map((e) => [e.sets, e.supersetGroup])).toEqual([[4, "x"], [3, "x"]]);
  });
});
