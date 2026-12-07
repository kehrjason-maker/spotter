/**
 * Kraftentwicklung je Übung über einen Zeitraum – eine Quelle für die Fortschrittsseite.
 * Grundlage: ausgewertete Einheiten (nur Arbeits-/Top-/Back-off-Sätze, keine Aufwärm- oder Drop-Sätze).
 * Das 1RM ist immer eine Schätzung (Epley, nur bis 15 Wiederholungen inkl. RIR) und wird so gekennzeichnet.
 * Verschiedene Übungen/Maschinen haben eigene IDs und werden nie miteinander verglichen.
 */
import { addDays } from "../../dates";
import { analyzeTrend, estimateOneRepMax, type SessionPerformance, type TrendAnalysis } from "../progression/engine";
import { countsForRecords } from "../workout/sets";

export type StrengthMode = "load" | "assisted" | "time";

export interface StrengthRow {
  exerciseId: string;
  mode: StrengthMode;
  /** Einheiten im Zeitraum */
  sessions: number;
  /** Einheiten pro Woche im Zeitraum (gerundet auf 0,1) */
  perWeek: number;
  lastDate: string;
  /** Geschätztes 1RM der jüngsten und der ältesten Einheit im Zeitraum (nur Last-Übungen) */
  latestE1rm: number | null;
  startE1rm: number | null;
  /** Veränderung in Prozent (null bei < 2 Einheiten oder ohne Schätzung) */
  changePct: number | null;
  /** Bester Wert über die gesamte Historie */
  bestE1rm: number | null;
  heaviest: { weightKg: number; reps: number } | null;
  /** Meiste Wiederholungen in einem Satz (Körpergewicht/Unterstützung) */
  maxReps: number | null;
  /** Arbeitssätze im Zeitraum */
  workingSets: number;
  trend: TrendAnalysis;
}

function sessionE1rm(s: SessionPerformance): number | null {
  let best: number | null = null;
  for (const x of s.sets) {
    if (!countsForRecords(x.type)) continue;
    const e = estimateOneRepMax(x.weightKg, x.reps, x.rir);
    if (e !== null && (best === null || e > best)) best = e;
  }
  return best;
}

export function strengthOverview(
  history: Record<string, SessionPerformance[]>,
  opts: { today: string; weeks: number; mode: (id: string) => StrengthMode },
): StrengthRow[] {
  const from = addDays(opts.today, -opts.weeks * 7);
  const rows: StrengthRow[] = [];
  for (const [exerciseId, all] of Object.entries(history)) {
    const mode = opts.mode(exerciseId);
    if (mode === "time" || !all.length) continue;
    const sorted = [...all].sort((a, b) => b.date.localeCompare(a.date));
    const inWindow = sorted.filter((s) => s.date.slice(0, 10) >= from);
    if (!inWindow.length) continue;
    const records = (s: SessionPerformance) => s.sets.filter((x) => countsForRecords(x.type) && x.reps > 0);
    const useE1rm = mode === "load";
    const latestE1rm = useE1rm ? sessionE1rm(inWindow[0]) : null;
    const startE1rm = useE1rm && inWindow.length >= 2 ? sessionE1rm(inWindow[inWindow.length - 1]) : null;
    let bestE1rm: number | null = null;
    let heaviest: StrengthRow["heaviest"] = null;
    let maxReps: number | null = null;
    for (const s of sorted) {
      const e = useE1rm ? sessionE1rm(s) : null;
      if (e !== null && (bestE1rm === null || e > bestE1rm)) bestE1rm = e;
      for (const x of records(s)) {
        if (mode === "load" && x.weightKg > 0 && (!heaviest || x.weightKg > heaviest.weightKg || (x.weightKg === heaviest.weightKg && x.reps > heaviest.reps)))
          heaviest = { weightKg: x.weightKg, reps: x.reps };
        if (maxReps === null || x.reps > maxReps) maxReps = x.reps;
      }
    }
    rows.push({
      exerciseId,
      mode,
      sessions: inWindow.length,
      perWeek: Math.round((inWindow.length / opts.weeks) * 10) / 10,
      lastDate: inWindow[0].date.slice(0, 10),
      latestE1rm,
      startE1rm,
      changePct: latestE1rm !== null && startE1rm !== null && startE1rm > 0 ? Math.round(((latestE1rm - startE1rm) / startE1rm) * 1000) / 10 : null,
      bestE1rm,
      heaviest,
      maxReps: mode === "load" && heaviest ? null : maxReps,
      workingSets: inWindow.reduce((n, s) => n + records(s).length, 0),
      trend: analyzeTrend(sorted),
    });
  }
  return rows.sort((a, b) => b.sessions - a.sessions || b.lastDate.localeCompare(a.lastDate));
}
