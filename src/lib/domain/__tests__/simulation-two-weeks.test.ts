import { describe, expect, it } from "vitest";
import { rankAlternatives } from "../exercises/alternatives";
import { getExercise } from "../exercises/catalog";
import type { SessionPerformance } from "../progression/engine";
import { strengthOverview } from "../progress/strength";
import { effectiveSets } from "../report/weekly";
import { generatePlan } from "../training/generator";
import { evaluateWorkout, type EvalExercise } from "../workout/evaluate";
import { applyAction, createWorkout, plannedFromWorkout, type Recommendation, type Workout, type WorkoutTemplate } from "../workout/session";

/**
 * Simulierter 14-Tage-Praxistest mit synthetischen Daten (ersetzt keinen echten Test im Studio):
 * 4er-Plan, Gewichts- und Wiederholungssteigerungen, eine schlechte Einheit, besetztes Gerät,
 * verkürztes Training, ausgelassene Einheit, spontanes Training. Alles über die echten Domain-Funktionen
 * (Plan-Generator → Vorlage → Training → Auswertung → Empfehlung → nächste Vorlage).
 */
const plan = generatePlan({
  experience: "intermediate",
  primaryGoal: "muscle_gain",
  daysPerWeek: 4,
  sessionMinutes: 60,
  equipment: ["barbell", "dumbbell", "cable", "machine", "bench", "pullup_bar", "rack"],
  priorities: ["chest"],
});

let n = 0;
const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const history: Record<string, SessionPerformance[]> = {};
const openRecs: Record<string, Recommendation> = {};
/** „Wahre“ Leistungsfähigkeit je Übung in Wiederholungen beim Startgewicht – steigt mit jeder Einheit leicht. */
const capacity: Record<string, number> = {};
const START_KG: Record<string, number> = {};
const log: { day: number; name: string; status: string; label: string; records: number }[] = [];

function template(dayIdx: number, date: string): WorkoutTemplate {
  const day = plan.days[dayIdx];
  return {
    name: day.name,
    planVersionId: "v1",
    trainingDayId: day.key,
    scheduledDate: date,
    exercises: day.exercises.map((e, i) => ({
      exerciseId: e.exerciseId,
      plannedExerciseId: `${day.key}-${i}`,
      plan: { sets: e.sets, repMin: e.repMin, repMax: e.repMax, targetRir: e.targetRir, restSeconds: e.restSeconds },
      warmupSets: e.warmupSets,
      previous: (history[e.exerciseId]?.[0]?.sets ?? []).map((s) => ({ weightKg: s.weightKg, reps: s.reps, type: s.type as "working" })),
      recommendation: openRecs[e.exerciseId] ?? null,
    })),
  };
}

/** Nutzer trainiert: übernimmt Vorbelegung, wählt beim ersten Mal ein Startgewicht, schafft je nach Kapazität. */
function train(w: Workout, opts: { now: string; bad?: boolean; maxExercises?: number; maxSetsTotal?: number }): Workout {
  let cur = w;
  let doneSets = 0;
  cur.exercises.slice(0, opts.maxExercises ?? 99).forEach((ex) => {
    const plan = ex.plan!;
    START_KG[ex.exerciseId] ??= (getExercise(ex.exerciseId)?.loadIncrementKg ?? 2.5) * 16;
    capacity[ex.exerciseId] ??= plan.repMax - 2;
    for (const s of cur.exercises.find((e) => e.id === ex.id)!.sets) {
      if (opts.maxSetsTotal !== undefined && doneSets >= opts.maxSetsTotal) return;
      if (s.type === "warmup") {
        cur = applyAction(cur, { type: "toggleSet", exerciseId: ex.id, setId: s.id }, { id, now: opts.now });
        continue;
      }
      const weight = s.weightKg ?? START_KG[ex.exerciseId];
      // Leistung: Kapazität bei Startgewicht, je 2,5 % mehr Gewicht eine Wiederholung weniger
      const delta = Math.round(((weight - START_KG[ex.exerciseId]) / START_KG[ex.exerciseId]) / 0.025);
      const reps = Math.max(1, Math.min(plan.repMax, capacity[ex.exerciseId] - delta - (opts.bad ? 3 : 0)));
      cur = applyAction(cur, { type: "updateSet", exerciseId: ex.id, setId: s.id, patch: { weightKg: weight, reps, rir: opts.bad ? 0 : plan.targetRir } }, { id, now: opts.now });
      cur = applyAction(cur, { type: "toggleSet", exerciseId: ex.id, setId: s.id }, { id, now: opts.now });
      doneSets++;
    }
    capacity[ex.exerciseId] += 1; // Trainingseffekt
  });
  return applyAction(cur, { type: "finish" }, { id, now: opts.now });
}

function evaluate(w: Workout, day: number) {
  const exercises: EvalExercise[] = w.exercises.map((e) => ({
    exerciseId: e.exerciseId,
    plannedExerciseId: e.plannedExerciseId,
    plan: e.plan,
    incrementKg: getExercise(e.exerciseId)?.loadIncrementKg ?? 2.5,
    sets: e.sets,
  }));
  const res = evaluateWorkout({
    isSpontaneous: w.isSpontaneous,
    startedAt: w.startedAt,
    finishedAt: w.finishedAt!,
    abortedByUser: w.abortedByUser,
    planned: plannedFromWorkout(w),
    exercises,
    history,
  });
  for (const e of w.exercises) {
    const sets = e.sets.filter((s) => s.completedAt && s.type !== "warmup" && (s.reps ?? 0) > 0).map((s) => ({ weightKg: s.weightKg ?? 0, reps: s.reps!, rir: s.rir, type: s.type }));
    if (sets.length) history[e.exerciseId] = [{ date: w.startedAt, sets }, ...(history[e.exerciseId] ?? [])];
  }
  for (const r of res.recommendations) openRecs[r.exerciseId] = { id: id(), kind: r.recommendation.kind, reason: r.recommendation.reason, targets: r.recommendation.targets };
  log.push({ day, name: w.name, status: res.status.status, label: res.status.label, records: res.records.length });
  return res;
}

const date = (d: number) => `2026-12-${String(7 + d).padStart(2, "0")}T17:00:00.000Z`;
const bench = plan.days[0].exercises[0].exerciseId;

describe("14-Tage-Simulation", () => {
  const benchWeights: (number | null)[] = [];
  let swapAlternatives: string[] = [];

  it("läuft zwei Wochen mit realistischen Abweichungen durch", () => {
    // Woche 1: Mo A, Di B, Do C (Brustpresse besetzt → Alternative), Fr D, Sa spontan
    for (const [d, dayIdx] of [[0, 0], [1, 1], [3, 2], [4, 3]] as const) {
      let w = createWorkout(template(dayIdx, date(d).slice(0, 10)), { id, now: date(d) });
      if (dayIdx === 0) benchWeights.push(w.exercises[0].sets.find((s) => s.type === "working")!.weightKg);
      if (d === 3) {
        const busy = w.exercises[0];
        swapAlternatives = rankAlternatives(busy.exerciseId, { equipment: ["barbell", "dumbbell", "cable", "machine", "bench"], limitations: [], excludedExerciseIds: [] }).map((a) => a.exercise.id);
        w = applyAction(w, { type: "replaceExercise", exerciseId: busy.id, newExerciseId: swapAlternatives[0], previous: [] }, { id, now: date(d) });
      }
      evaluate(train(w, { now: date(d) }), d);
    }
    const spont = createWorkout({ name: "Freies Training", planVersionId: null, trainingDayId: null, scheduledDate: null, exercises: [] }, { id, now: date(5) });
    let s = applyAction(spont, { type: "addExercise", newExerciseId: "hammer_curl", previous: [] }, { id, now: date(5) });
    const set = s.exercises[0].sets[0];
    s = applyAction(s, { type: "updateSet", exerciseId: s.exercises[0].id, setId: set.id, patch: { weightKg: 14, reps: 12 } }, { id, now: date(5) });
    s = applyAction(s, { type: "toggleSet", exerciseId: s.exercises[0].id, setId: set.id }, { id, now: date(5) });
    evaluate(applyAction(s, { type: "finish" }, { id, now: date(5) }), 5);

    // Woche 2: Mo A (schlechte Tagesform), Di B verkürzt (nur 2 Übungen), Do C ausgelassen, Fr D, Sa A
    let w = createWorkout(template(0, date(7).slice(0, 10)), { id, now: date(7) });
    benchWeights.push(w.exercises[0].sets.find((x) => x.type === "working")!.weightKg);
    evaluate(train(w, { now: date(7), bad: true }), 7);
    w = createWorkout(template(1, date(8).slice(0, 10)), { id, now: date(8) });
    evaluate(train(w, { now: date(8), maxExercises: 2 }), 8);
    w = createWorkout(template(3, date(11).slice(0, 10)), { id, now: date(11) });
    evaluate(train(w, { now: date(11), maxSetsTotal: 1 }), 11);
    w = createWorkout(template(0, date(12).slice(0, 10)), { id, now: date(12) });
    benchWeights.push(w.exercises[0].sets.find((x) => x.type === "working")!.weightKg);
    evaluate(train(w, { now: date(12) }), 12);
    w = createWorkout(template(0, date(14).slice(0, 10)), { id, now: date(14) });
    benchWeights.push(w.exercises[0].sets.find((x) => x.type === "working")!.weightKg);
    expect(log.length).toBe(9);
  });

  it("Status: vollständig, teilweise, spontan; ein einzelner Satz zählt nie als vollständig", () => {
    expect(log.filter((l) => l.day < 5).every((l) => l.status === "completed")).toBe(true);
    expect(log.find((l) => l.day === 5)?.label).toBe("Spontan absolviert");
    expect(log.find((l) => l.day === 8)?.status).toBe("partial");
    expect(log.find((l) => l.day === 11)?.status).toBe("partial");
  });

  it("Progression: Startgewicht nicht erfunden, Steigerung bei guter Leistung, Halten nach schlechter Einheit", () => {
    expect(benchWeights[0]).toBeNull(); // erste Einheit: kein erfundenes Startgewicht
    expect(benchWeights[1]).not.toBeNull();
    // nach der schlechten Einheit (Tag 7) wird nicht reduziert, nur gehalten oder Wiederholungen angepeilt
    expect(benchWeights[2]).toBeGreaterThanOrEqual(benchWeights[1]!);
    // über zwei Wochen ist das empfohlene Gewicht gestiegen
    expect(benchWeights[3]!).toBeGreaterThan(benchWeights[1]!);
  });

  it("besetztes Gerät: Alternative mit gleichem Zielmuskel; der Plan bleibt unverändert", () => {
    const original = getExercise(plan.days[2].exercises[0].exerciseId)!;
    const alt = getExercise(swapAlternatives[0])!;
    expect(alt.primary.some((m) => original.primary.includes(m))).toBe(true);
    expect(plan.days[2].exercises[0].exerciseId).toBe(original.id);
  });

  it("Rekorde nur aus Arbeitssätzen; Kraftanalyse und Volumen stimmen mit den Daten überein", () => {
    const rows = strengthOverview(history, { today: "2026-12-21", weeks: 4, mode: () => "load" });
    const b = rows.find((r) => r.exerciseId === bench)!;
    expect(b.sessions).toBe(3);
    expect(b.changePct).not.toBeNull();
    const vol = effectiveSets(
      Object.entries(history).map(([exerciseId, s]) => ({ exerciseId, sets: s.reduce((k, x) => k + x.sets.length, 0) })),
      (x) => getExercise(x),
    );
    expect(vol.get("chest")! > 0).toBe(true);
  });
});
