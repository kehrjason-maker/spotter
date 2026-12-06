/**
 * Kennzahlen einer gespeicherten Einheit und Vergleich mit einer vergleichbaren früheren Einheit.
 * Grundlage sind ausschließlich erledigte Arbeitssätze mit Wiederholungen (wie bei Rekorden,
 * Empfehlungen und Verlauf), damit alle Ansichten dieselben Zahlen zeigen.
 */
import { getExercise } from "../exercises/catalog";
import type { Muscle } from "../muscles";
import { estimateOneRepMax } from "../progression/engine";

export interface SummarySet {
  type: string;
  weightKg: number | null;
  reps: number | null;
  rir: number | null;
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
  /** Bestes geschätztes 1RM der Einheit (null bei Körpergewicht oder >15 Wdh.). */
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

const isWorkingDone = (s: SummarySet) => s.type !== "warmup" && s.completedAt !== null && (s.reps ?? 0) > 0;

export function sessionFigures(exercises: SummaryExercise[]): SessionFigures {
  const byMuscle = new Map<Muscle, number>();
  const figures: ExerciseFigures[] = [];
  for (const e of exercises) {
    const done = e.sets.filter(isWorkingDone);
    let volume = 0;
    let reps = 0;
    let best: number | null = null;
    let top: ExerciseFigures["topSet"] = null;
    for (const s of done) {
      const r = s.reps as number;
      reps += r;
      if (s.weightKg) volume += s.weightKg * r;
      // Wie Rekorderkennung und Verlauf: ohne subjektive RIR-Angabe.
      const e1 = s.weightKg ? estimateOneRepMax(s.weightKg, r) : null;
      if (e1 !== null && (best === null || e1 > best)) best = e1;
      if (!top || (s.weightKg ?? 0) > (top.weightKg ?? 0) || ((s.weightKg ?? 0) === (top.weightKg ?? 0) && r > top.reps)) top = { weightKg: s.weightKg, reps: r };
    }
    figures.push({ exerciseId: e.exerciseId, workingSets: done.length, reps, volumeKg: volume, bestE1rm: best, topSet: top });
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
  /** Vergleichsgröße: geschätztes 1RM, sonst Wiederholungen (Körpergewicht). */
  metric: "e1rm" | "reps";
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
    if (c.bestE1rm !== null && p.bestE1rm !== null) {
      const rel = (c.bestE1rm - p.bestE1rm) / p.bestE1rm;
      exercises.push({ exerciseId: c.exerciseId, metric: "e1rm", current: c.bestE1rm, previous: p.bestE1rm, trend: rel > E1RM_TOLERANCE ? "up" : rel < -E1RM_TOLERANCE ? "down" : "same" });
    } else if (c.bestE1rm === null && p.bestE1rm === null) {
      exercises.push({ exerciseId: c.exerciseId, metric: "reps", current: c.reps, previous: p.reps, trend: c.reps > p.reps ? "up" : c.reps < p.reps ? "down" : "same" });
    }
  }
  return { volumeDeltaKg: current.volumeKg - previous.volumeKg, setsDelta: current.workingSets - previous.workingSets, exercises };
}
