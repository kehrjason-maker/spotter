/**
 * Langfristige Trainingsziele und ihr Fortschritt – rein aus erfassten Trainingsdaten.
 * Kein Ziel wird geschätzt erreicht: Fehlen Daten, bleibt der aktuelle Wert null („noch keine Daten“).
 */
import { formatDecimalDe } from "../../dates";
import { estimateOneRepMax, type SessionPerformance } from "../progression/engine";
import { countsForRecords } from "../workout/sets";

export const GOAL_KINDS = ["exercise_weight", "exercise_reps", "weekly_sessions", "muscle_frequency", "maintain_strength"] as const;
export type GoalKind = (typeof GOAL_KINDS)[number];

export const GOAL_KIND_LABELS_DE: Record<GoalKind, string> = {
  exercise_weight: "Gewicht bei einer Übung (z. B. 120 kg Bankdrücken)",
  exercise_reps: "Wiederholungen in einem Satz (z. B. 10 Klimmzüge)",
  weekly_sessions: "Trainings pro Woche",
  muscle_frequency: "Muskelgruppe regelmäßig trainieren",
  maintain_strength: "Kraft halten (z. B. während einer Diät)",
};

export interface TrainingGoal {
  id: string;
  kind: GoalKind;
  exerciseId: string | null;
  muscleId: string | null;
  targetValue: number | null;
  baselineValue: number | null;
  createdAt: string;
}

export interface GoalData {
  /** Einheiten je Übung, neueste zuerst */
  history: Record<string, SessionPerformance[]>;
  /** Abgeschlossene Trainings je Woche, älteste zuerst (letzte vollständige Wochen) */
  sessionsPerWeek: number[];
  /** Trainingstage je Muskel und Woche (direkt trainiert), älteste zuerst */
  muscleDaysPerWeek: Record<string, number[]>;
}

export interface GoalProgress {
  current: number | null;
  /** 0–1, null ohne Daten */
  share: number | null;
  achieved: boolean;
  /** Kurzer Stand, z. B. „102,5 kg von 120 kg“ */
  status: string;
  /** Nächstes Zwischenziel, z. B. „Nächster Schritt: 105 kg“ */
  milestone: string | null;
}

const kg = (n: number) => `${formatDecimalDe(n)} kg`;

/** Schwerstes Gewicht mit mindestens einer Wiederholung (Arbeits-/Top-/Back-off-Sätze). */
export function heaviestWeight(sessions: SessionPerformance[]): number | null {
  let best: number | null = null;
  for (const s of sessions) for (const x of s.sets) if (countsForRecords(x.type) && x.reps > 0 && x.weightKg > 0 && (best === null || x.weightKg > best)) best = x.weightKg;
  return best;
}

export function maxRepsInSet(sessions: SessionPerformance[]): number | null {
  let best: number | null = null;
  for (const s of sessions) for (const x of s.sets) if (countsForRecords(x.type) && (best === null || x.reps > best)) best = x.reps;
  return best;
}

/** Bestes geschätztes 1RM einer Einheit. */
function e1rmOf(s: SessionPerformance | undefined): number | null {
  if (!s) return null;
  let best: number | null = null;
  for (const x of s.sets) {
    if (!countsForRecords(x.type)) continue;
    const e = estimateOneRepMax(x.weightKg, x.reps, x.rir);
    if (e !== null && (best === null || e > best)) best = e;
  }
  return best;
}

/** Ausgangswert beim Anlegen eines Ziels (serverseitig aus der Historie). */
export function goalBaseline(kind: GoalKind, sessions: SessionPerformance[]): number | null {
  if (kind === "exercise_weight") return heaviestWeight(sessions);
  if (kind === "exercise_reps") return maxRepsInSet(sessions);
  if (kind === "maintain_strength") return e1rmOf(sessions[0]);
  return null;
}

function avg(xs: number[]): number | null {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
}

export function goalProgress(goal: TrainingGoal, data: GoalData): GoalProgress {
  const target = goal.targetValue;
  const sessions = goal.exerciseId ? (data.history[goal.exerciseId] ?? []) : [];
  const shareOf = (cur: number | null, base: number | null, t: number | null) => {
    if (cur === null || t === null) return null;
    const b = base !== null && base < t ? base : 0;
    return Math.max(0, Math.min(1, (cur - b) / (t - b || 1)));
  };
  switch (goal.kind) {
    case "exercise_weight": {
      const cur = heaviestWeight(sessions);
      const achieved = cur !== null && target !== null && cur >= target;
      const step = cur !== null && target !== null && !achieved ? Math.min(target, Math.ceil((cur * 1.025) / 2.5) * 2.5) : null;
      return {
        current: cur,
        share: shareOf(cur, goal.baselineValue, target),
        achieved,
        status: cur === null ? "Noch keine Daten" : `${kg(cur)} von ${kg(target ?? 0)}`,
        milestone: step !== null && step > (cur ?? 0) ? `Nächster Schritt: ${kg(step)}` : null,
      };
    }
    case "exercise_reps": {
      const cur = maxRepsInSet(sessions);
      const achieved = cur !== null && target !== null && cur >= target;
      return {
        current: cur,
        share: shareOf(cur, goal.baselineValue, target),
        achieved,
        status: cur === null ? "Noch keine Daten" : `${cur} von ${target} Wiederholungen`,
        milestone: cur !== null && !achieved ? `Nächster Schritt: ${cur + 1} Wiederholungen` : null,
      };
    }
    case "weekly_sessions": {
      const weeks = data.sessionsPerWeek.slice(-4);
      const cur = avg(weeks);
      const hit = weeks.filter((n) => target !== null && n >= target).length;
      return {
        current: cur === null ? null : Math.round(cur * 10) / 10,
        share: weeks.length && target ? hit / weeks.length : null,
        achieved: weeks.length === 4 && hit === 4,
        status: weeks.length ? `In ${hit} von ${weeks.length} Wochen erreicht (Ø ${formatDecimalDe(Math.round((cur ?? 0) * 10) / 10)} pro Woche)` : "Noch keine Daten",
        milestone: null,
      };
    }
    case "muscle_frequency": {
      const weeks = (data.muscleDaysPerWeek[goal.muscleId ?? ""] ?? []).slice(-4);
      const cur = avg(weeks);
      const hit = weeks.filter((n) => target !== null && n >= target).length;
      return {
        current: cur === null ? null : Math.round(cur * 10) / 10,
        share: weeks.length && target ? hit / weeks.length : null,
        achieved: weeks.length === 4 && hit === 4,
        status: weeks.length ? `In ${hit} von ${weeks.length} Wochen mindestens ${target}× trainiert` : "Noch keine Daten",
        milestone: null,
      };
    }
    case "maintain_strength": {
      const cur = e1rmOf(sessions[0]);
      const base = goal.baselineValue;
      const ratio = cur !== null && base ? cur / base : null;
      return {
        current: cur,
        share: ratio === null ? null : Math.min(1, ratio),
        achieved: false, // Daueraufgabe: wird gehalten, nicht abgeschlossen
        status:
          ratio === null
            ? "Noch keine Daten"
            : ratio >= 0.95
              ? `Gehalten: geschätztes 1RM ${kg(cur!)} (Start ${kg(base!)})`
              : `Gesunken: geschätztes 1RM ${kg(cur!)} statt ${kg(base!)} (−${Math.round((1 - ratio) * 100)} %)`,
        milestone: null,
      };
    }
  }
}
