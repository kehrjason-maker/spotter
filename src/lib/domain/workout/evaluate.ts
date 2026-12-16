/**
 * Auswertung eines abgeschlossenen Workouts (rein, testbar):
 * Status, persönliche Rekorde und Progressionsempfehlungen für die nächste Einheit.
 */
import {
  detectPersonalRecords,
  emptyBests,
  recommendProgression,
  type PrType,
  type ProgressionRecommendation,
  type SessionPerformance,
  type SetPerformance,
} from "../progression/engine";
import { countsForProgression, countsForRecords, isDoneWorkingSet, type SetType } from "./sets";
import { deriveWorkoutStatus, type WorkoutStatusResult } from "./status";

export interface EvalSet {
  id: string;
  type: SetType;
  weightKg: number | null;
  reps: number | null;
  rir: number | null;
  durationSeconds?: number | null;
  completedAt: string | null;
}

export interface EvalExercise {
  exerciseId: string;
  plannedExerciseId: string | null;
  plan: { sets: number; repMin: number; repMax: number; targetRir: number | null } | null;
  incrementKg: number;
  /** Erfassungsart (Unterstützung bzw. Halteübung): keine Last-/1RM-Rekorde, eigene Progression. */
  loadMode?: "load" | "assisted" | "time";
  sets: EvalSet[];
}

export interface EvalInput {
  isSpontaneous: boolean;
  startedAt: string;
  finishedAt: string;
  abortedByUser: boolean;
  /** Geplante Übungen des Trainingstags (aus dem Plan, nicht aus dem Workout). */
  planned: { plannedExerciseId: string; sets: number }[];
  exercises: EvalExercise[];
  /** Frühere ausgewertete Einheiten je Übung, neueste zuerst (`deload`: lag in einer Entlastungswoche). */
  history: Record<string, (SessionPerformance & { deload?: boolean })[]>;
  /** Training in einer Entlastungswoche: zählt für Status und Rekorde, erzeugt aber keine Empfehlungen. */
  isDeload?: boolean;
}

export interface PrRecord {
  exerciseId: string;
  setId: string;
  type: PrType;
  value: number;
  weightKg: number;
  reps: number;
}

export interface RecommendationOut {
  exerciseId: string;
  plannedExerciseId: string | null;
  recommendation: ProgressionRecommendation;
}

export interface EvalResult {
  status: WorkoutStatusResult;
  records: PrRecord[];
  recommendations: RecommendationOut[];
}

function doneWorking(sets: EvalSet[]): EvalSet[] {
  return sets.filter(isDoneWorkingSet);
}

export function evaluateWorkout(input: EvalInput): EvalResult {
  const status = deriveWorkoutStatus({
    isSpontaneous: input.isSpontaneous,
    startedAt: input.startedAt,
    finishedAt: input.finishedAt,
    abortedByUser: input.abortedByUser,
    planned: input.isSpontaneous ? [] : input.planned,
    performed: input.exercises.map((e) => ({ plannedExerciseId: e.plannedExerciseId, completedSets: doneWorking(e.sets).length })),
  });

  const records: PrRecord[] = [];
  const recommendations: RecommendationOut[] = [];
  // Mehrfach vorkommende Übung (z. B. zusätzlich hinzugefügt) gemeinsam auswerten.
  const byExercise = new Map<string, EvalExercise[]>();
  for (const e of input.exercises) byExercise.set(e.exerciseId, [...(byExercise.get(e.exerciseId) ?? []), e]);

  for (const [exerciseId, list] of byExercise) {
    const mode = list[0].loadMode ?? "load";
    // Halteübungen (Sekunden) zählen für den Status, haben aber keine Rekorde oder Gewichtsempfehlungen.
    if (mode === "time") continue;
    const done = list.flatMap((e) => doneWorking(e.sets)).filter((s) => (s.reps ?? 0) > 0);
    if (!done.length) continue;
    const history = input.history[exerciseId] ?? [];

    // Rekorde: Bestwerte aus der gesamten Historie (älteste zuerst) aufbauen.
    let bests = emptyBests();
    for (const h of [...history].reverse()) bests = detectPersonalRecords(h.sets, bests).bests;
    const perf: (SetPerformance & { id: string })[] = done.map((s) => ({ id: s.id, weightKg: s.weightKg ?? 0, reps: s.reps as number, rir: s.rir, type: s.type }));
    // Bei Unterstützung wäre „mehr Gewicht“ leichter: keine Rekorde. Drop-Sätze setzen keine Rekorde.
    const { events } = mode === "assisted" ? { events: [] } : detectPersonalRecords(perf.filter((p) => countsForRecords(p.type)), bests);
    for (const ev of events.filter((e) => !implausibleRecord(e, history.length))) {
      const set = ev.set as SetPerformance & { id: string };
      records.push({ exerciseId, setId: set.id, type: ev.type, value: ev.value, weightKg: set.weightKg, reps: set.reps });
    }

    // Empfehlung nur bei geplanten Übungen (Wiederholungsbereich bekannt), nie aus einer Entlastungswoche.
    const planned = list.find((e) => e.plan);
    if (planned?.plan && !input.isDeload) {
      const current: SessionPerformance = { date: input.finishedAt, sets: perf.map(({ weightKg, reps, rir, type }) => ({ weightKg, reps, rir, type })) };
      // Mit Back-off-Sätzen gilt die Empfehlung nur für die Arbeits-/Top-Sätze.
      const backoffs = perf.filter((p) => p.type === "backoff").length;
      const basisSets = perf.filter((p) => countsForProgression(p.type)).length;
      const recommendation = recommendProgression({
        repMin: planned.plan.repMin,
        repMax: planned.plan.repMax,
        targetRir: planned.plan.targetRir ?? 2,
        targetSets: backoffs > 0 && basisSets > 0 ? Math.max(1, Math.min(basisSets, planned.plan.sets - backoffs)) : planned.plan.sets,
        incrementKg: planned.incrementKg,
        loadMode: mode === "assisted" ? "assisted" : "load",
        // Entlastungswochen sind bewusst leichter und gehören nicht in den Leistungsverlauf der Progression.
        history: [current, ...history.filter((h) => !h.deload)],
      });
      recommendations.push({ exerciseId, plannedExerciseId: planned.plannedExerciseId, recommendation });
    }
  }

  return { status, records, recommendations };
}

/**
 * Schutz vor Rekorden aus Tippfehlern: Bei gefestigter Historie (≥ 3 Einheiten) ist ein Sprung von
 * mehr als 40 % über den bisherigen Bestwert (Gewicht oder geschätztes 1RM) praktisch ausgeschlossen.
 * Solche Werte werden nicht als Rekord gespeichert; der Satz selbst bleibt unverändert erhalten.
 */
export function implausibleRecord(ev: { type: string; previous: number | null; value: number }, historySessions: number): boolean {
  if (historySessions < 3 || ev.previous === null || ev.previous <= 0) return false;
  if (ev.type !== "weight" && ev.type !== "e1rm") return false;
  return ev.value > ev.previous * 1.4;
}

/**
 * Wurde eine offene Empfehlung befolgt? Maßgeblich ist das Gewicht des ersten
 * erledigten Arbeitssatzes (Wiederholungen schwanken naturgemäß).
 */
export function resolveRecommendation(
  targets: { weightKg: number | null; reps: number }[],
  sets: EvalSet[],
): { status: "accepted" | "overridden"; override: { weightKg: number | null; reps: number } | null } | null {
  const first = doneWorking(sets)[0];
  if (!first || !targets.length) return null;
  const target = targets[0].weightKg;
  const actual = first.weightKg;
  const same = target === null || actual === null ? target === actual || target === null : Math.abs(target - actual) < 0.01;
  return same
    ? { status: "accepted", override: null }
    : { status: "overridden", override: { weightKg: actual, reps: first.reps as number } };
}
