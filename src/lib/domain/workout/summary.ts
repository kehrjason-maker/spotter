/**
 * Kennzahlen einer gespeicherten Einheit und Vergleich mit einer vergleichbaren früheren Einheit.
 * Grundlage sind ausschließlich erledigte Arbeitssätze mit Wiederholungen (wie bei Rekorden,
 * Empfehlungen und Verlauf), damit alle Ansichten dieselben Zahlen zeigen.
 */
import { getExercise, loadModeOf } from "../exercises/catalog";
import type { Muscle } from "../muscles";
import { estimateOneRepMax } from "../progression/engine";
import { isDoneWorkingSet } from "./sets";

export interface SummarySet {
  type: string;
  weightKg: number | null;
  reps: number | null;
  rir: number | null;
  durationSeconds?: number | null;
  completedAt: string | null;
}

export interface SummaryExercise {
  exerciseId: string;
  sets: SummarySet[];
}

export interface ExerciseFigures {
  exerciseId: string;
  workingSets: number;
  reps: number;
  volumeKg: number;
  /** Gehaltene Zeit in Sekunden (Halteübungen). */
  durationSeconds: number;
  /** Bestes geschätztes 1RM der Einheit (null bei Körpergewicht, Unterstützung oder >15 Wdh.). */
  bestE1rm: number | null;
  /** Schwerster Satz (Gewicht, dann Wiederholungen). */
  topSet: { weightKg: number | null; reps: number } | null;
}

export interface SessionFigures {
  workingSets: number;
  reps: number;
  volumeKg: number;
  exercises: ExerciseFigures[];
  /** Direkte Arbeitssätze je Muskelgruppe (Hauptmuskeln der Übung), absteigend. */
  muscles: { muscle: Muscle; sets: number }[];
}

const isWorkingDone = (s: SummarySet) => isDoneWorkingSet(s);

export function sessionFigures(exercises: SummaryExercise[]): SessionFigures {
  const byMuscle = new Map<Muscle, number>();
  const figures: ExerciseFigures[] = [];
  for (const e of exercises) {
    const done = e.sets.filter(isWorkingDone);
    const mode = loadModeOf(e.exerciseId);
    let volume = 0;
    let reps = 0;
    let duration = 0;
    let best: number | null = null;
    let top: ExerciseFigures["topSet"] = null;
    for (const s of done) {
      duration += s.durationSeconds ?? 0;
      if (!s.reps) continue;
      const r = s.reps;
      reps += r;
      // Unterstützung ist keine Last: zählt weder zum Volumen noch zum 1RM.
      if (mode === "assisted") {
        if (!top || (s.weightKg ?? 0) < (top.weightKg ?? 0) || ((s.weightKg ?? 0) === (top.weightKg ?? 0) && r > top.reps)) top = { weightKg: s.weightKg, reps: r };
        continue;
      }
      if (s.weightKg) volume += s.weightKg * r;
      // Wie Rekorderkennung und Verlauf: ohne subjektive RIR-Angabe.
      const e1 = s.weightKg ? estimateOneRepMax(s.weightKg, r) : null;
      if (e1 !== null && (best === null || e1 > best)) best = e1;
      if (!top || (s.weightKg ?? 0) > (top.weightKg ?? 0) || ((s.weightKg ?? 0) === (top.weightKg ?? 0) && r > top.reps)) top = { weightKg: s.weightKg, reps: r };
    }
    figures.push({ exerciseId: e.exerciseId, workingSets: done.length, reps, volumeKg: volume, durationSeconds: duration, bestE1rm: best, topSet: top });
    if (done.length) for (const m of getExercise(e.exerciseId)?.primary ?? []) byMuscle.set(m, (byMuscle.get(m) ?? 0) + done.length);
  }
  return {
    workingSets: figures.reduce((n, f) => n + f.workingSets, 0),
    reps: figures.reduce((n, f) => n + f.reps, 0),
    // Gerundet wird nur die Summe (identisch zu workoutTotals im Trainingsmodus).
    volumeKg: Math.round(figures.reduce((n, f) => n + f.volumeKg, 0)),
    exercises: figures,
    muscles: [...byMuscle].map(([muscle, sets]) => ({ muscle, sets })).sort((a, b) => b.sets - a.sets),
  };
}

export type Trend = "up" | "down" | "same";

export interface ExerciseComparison {
  exerciseId: string;
  /**
   * Vergleichsgröße: geschätztes 1RM; Wiederholungen bei Körpergewicht bzw. gleicher Unterstützung;
   * Unterstützung (kg, weniger = besser) bei geänderter Unterstützung; gehaltene Sekunden bei Halteübungen.
   */
  metric: "e1rm" | "reps" | "assist" | "duration";
  current: number;
  previous: number;
  trend: Trend;
}

export interface SessionComparison {
  volumeDeltaKg: number;
  setsDelta: number;
  exercises: ExerciseComparison[];
}

/** Toleranz, unterhalb der eine Veränderung als „gleich" gilt (Messrauschen, Rundung). */
const E1RM_TOLERANCE = 0.01;

/** Vergleicht nur Übungen, die in beiden Einheiten erledigte Arbeitssätze haben. */
export function compareSessions(current: SessionFigures, previous: SessionFigures): SessionComparison {
  const prev = new Map(previous.exercises.map((e) => [e.exerciseId, e]));
  const exercises: ExerciseComparison[] = [];
  for (const c of current.exercises) {
    const p = prev.get(c.exerciseId);
    if (!p || !c.workingSets || !p.workingSets) continue;
    const mode = loadModeOf(c.exerciseId);
    if (mode === "time") {
      exercises.push({ exerciseId: c.exerciseId, metric: "duration", current: c.durationSeconds, previous: p.durationSeconds, trend: cmp(c.durationSeconds, p.durationSeconds) });
      continue;
    }
    if (mode === "assisted") {
      const ca = c.topSet?.weightKg ?? 0;
      const pa = p.topSet?.weightKg ?? 0;
      if (ca === pa) exercises.push({ exerciseId: c.exerciseId, metric: "reps", current: c.reps, previous: p.reps, trend: cmp(c.reps, p.reps) });
      else exercises.push({ exerciseId: c.exerciseId, metric: "assist", current: ca, previous: pa, trend: cmp(pa, ca) });
      continue;
    }
    if (c.bestE1rm !== null && p.bestE1rm !== null) {
      const rel = (c.bestE1rm - p.bestE1rm) / p.bestE1rm;
      exercises.push({ exerciseId: c.exerciseId, metric: "e1rm", current: c.bestE1rm, previous: p.bestE1rm, trend: rel > E1RM_TOLERANCE ? "up" : rel < -E1RM_TOLERANCE ? "down" : "same" });
    } else if (c.bestE1rm === null && p.bestE1rm === null) {
      exercises.push({ exerciseId: c.exerciseId, metric: "reps", current: c.reps, previous: p.reps, trend: c.reps > p.reps ? "up" : c.reps < p.reps ? "down" : "same" });
    }
  }
  return { volumeDeltaKg: current.volumeKg - previous.volumeKg, setsDelta: current.workingSets - previous.workingSets, exercises };
}

const cmp = (a: number, b: number): Trend => (a > b ? "up" : a < b ? "down" : "same");
