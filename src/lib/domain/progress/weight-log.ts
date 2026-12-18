/**
 * Gewichts-Logbuch und Kennzahlen (Fortschritt · Gewicht). Grundlage ist der geglättete Trend aus
 * `weightTrend` (exponentiell gleitender Mittelwert), damit Anzeige, Wochenbericht und adaptive
 * Schätzung dieselben Zahlen verwenden.
 */
import type { TrendPoint } from "@/lib/domain/nutrition/adaptive";

const DAY_MS = 86_400_000;
const dayIndex = (d: string) => Math.round(Date.parse(`${d}T00:00:00Z`) / DAY_MS);
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Frühestens 7, höchstens 21 Tage Abstand zum Vergleichspunkt der Wochenrate. */
const RATE_MIN_DAYS = 7;
const RATE_MAX_DAYS = 21;

export interface WeightLogRow {
  date: string;
  weightKg: number;
  /** Gleitender Durchschnitt (Trend) an diesem Tag. */
  trendKg: number;
  /** Trendänderung in kg pro Woche bis zu diesem Tag; null ohne Messung 7–21 Tage davor. */
  weeklyRateKg: number | null;
}

/** Zeilen für das Logbuch, neueste zuerst. */
export function weightLogRows(trend: TrendPoint[]): WeightLogRow[] {
  const points = trend.filter((t): t is TrendPoint & { weightKg: number } => t.weightKg !== null);
  const rows = points.map((t, i) => {
    const idx = dayIndex(t.date);
    let ref: TrendPoint | null = null;
    for (let j = i - 1; j >= 0; j--) {
      if (idx - dayIndex(points[j].date) >= RATE_MIN_DAYS) {
        ref = points[j];
        break;
      }
    }
    const span = ref ? idx - dayIndex(ref.date) : 0;
    const weeklyRateKg = ref && span <= RATE_MAX_DAYS ? round2(((t.trendKg - ref.trendKg) / span) * 7) : null;
    return { date: t.date, weightKg: t.weightKg, trendKg: t.trendKg, weeklyRateKg };
  });
  return rows.reverse();
}

export interface WeightExtreme {
  kg: number;
  date: string;
  daysAgo: number;
}

/** Höchst- und Tiefstwert der Messungen; bei Gleichstand zählt die jüngste Messung. */
export function weightExtremes(entries: { date: string; weightKg: number }[], today: string): { max: WeightExtreme; min: WeightExtreme } | null {
  const valid = entries.filter((e) => e.weightKg > 0);
  if (!valid.length) return null;
  let max = valid[0];
  let min = valid[0];
  for (const e of valid) {
    if (e.weightKg > max.weightKg || (e.weightKg === max.weightKg && e.date > max.date)) max = e;
    if (e.weightKg < min.weightKg || (e.weightKg === min.weightKg && e.date > min.date)) min = e;
  }
  const ago = (d: string) => Math.max(0, dayIndex(today) - dayIndex(d));
  return {
    max: { kg: max.weightKg, date: max.date, daysAgo: ago(max.date) },
    min: { kg: min.weightKg, date: min.date, daysAgo: ago(min.date) },
  };
}

export type RateTone = "toward" | "away" | "neutral";

/**
 * Färbung der Wochenrate relativ zum Ziel: in Zielrichtung, entgegen oder neutral
 * (kein Ziel mit geplanter Änderung, Halten, oder Änderung unter 0,05 kg/Woche).
 */
export function rateTone(weeklyRateKg: number | null, plannedWeeklyChangeKg: number | null): RateTone {
  if (weeklyRateKg === null || Math.abs(weeklyRateKg) < 0.05) return "neutral";
  if (plannedWeeklyChangeKg === null || plannedWeeklyChangeKg === 0) return "neutral";
  return Math.sign(weeklyRateKg) === Math.sign(plannedWeeklyChangeKg) ? "toward" : "away";
}

/** „Heute“, „Gestern“, „Vor 5 Tagen“. */
export function daysAgoText(days: number): string {
  if (days <= 0) return "Heute";
  if (days === 1) return "Gestern";
  return `Vor ${days} Tagen`;
}
