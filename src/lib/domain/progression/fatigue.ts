/**
 * Datenaufbereitung für die Entlastungsempfehlung (`assessFatigue`).
 * Quelle: abgeschlossene Einheiten der letzten Wochen. Keine Kalenderregel („alle 6 Wochen“),
 * sondern nur echte Leistungsdaten und die Tagesform aus dem Check-in.
 */
import { assessFatigue, bestE1rm, type ExerciseTrend, type FatigueAssessment, type SetPerformance } from "./engine";

export interface FatigueSessionInput {
  date: string;
  exerciseId: string;
  sets: SetPerformance[];
}

/** Höchstens so viele Einheiten je Übung (neueste zuerst) gehen in die Bewertung ein. */
const MAX_SERIES = 6;

export function e1rmTrends(rows: FatigueSessionInput[]): ExerciseTrend[] {
  const byEx = new Map<string, { date: string; e1rm: number }[]>();
  for (const r of rows) {
    const e = bestE1rm({ date: r.date, sets: r.sets });
    if (e === null) continue;
    const list = byEx.get(r.exerciseId) ?? [];
    // Dieselbe Übung zweimal in einer Einheit: bester Wert zählt.
    const same = list.find((x) => x.date === r.date);
    if (same) same.e1rm = Math.max(same.e1rm, e);
    else list.push({ date: r.date, e1rm: e });
    byEx.set(r.exerciseId, list);
  }
  return [...byEx].map(([exerciseId, list]) => ({
    exerciseId,
    e1rmSeries: list
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, MAX_SERIES)
      .map((x) => x.e1rm),
  }));
}

/**
 * Tagesform aus dem Check-in (Energie 1 = sehr schlecht … 5 = sehr gut) als Ermüdung 1–5.
 * Nur wenn die letzten beiden Einheiten einen Check-in haben; sonst null (unbekannt, nicht „fit“).
 */
export function reportedFatigue(lastEnergies: (number | null)[]): number | null {
  const two = lastEnergies.slice(0, 2);
  if (two.length < 2 || two.some((e) => e === null)) return null;
  const avg = (two[0]! + two[1]!) / 2;
  return 6 - avg;
}

export function fatigueFromHistory(rows: FatigueSessionInput[], lastEnergies: (number | null)[]): FatigueAssessment {
  return assessFatigue(e1rmTrends(rows), reportedFatigue(lastEnergies));
}
