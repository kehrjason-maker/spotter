/**
 * Adaptive Energiebedarfsschätzung aus echten Nutzerdaten.
 *
 * Prinzip: Energiebilanz = Aufnahme − Verbrauch. Über mehrere Wochen ergibt die
 * geglättete Gewichtsänderung zusammen mit der dokumentierten Aufnahme eine
 * Schätzung des tatsächlichen Verbrauchs. Einzelne Messungen werden nie
 * direkt verwendet; bei unvollständigen Daten wird keine Anpassung empfohlen.
 */

import { KCAL_PER_KG, roundTo } from "./energy";

export interface DailyRecord {
  /** ISO-Datum YYYY-MM-DD in der Zeitzone des Nutzers. */
  date: string;
  /** Aufnahme an diesem Tag, null = nicht oder unvollständig erfasst. */
  intakeKcal: number | null;
  weightKg: number | null;
}

export interface TrendPoint {
  date: string;
  weightKg: number | null;
  trendKg: number;
}

/** Glättungsfaktor pro Tag (exponentiell gewichteter gleitender Mittelwert). */
export const TREND_ALPHA = 0.1;

const DAY_MS = 86_400_000;
const dayIndex = (d: string) => Math.round(Date.parse(`${d}T00:00:00Z`) / DAY_MS);

/**
 * Exponentiell geglätteter Gewichtstrend. Lücken zwischen Messungen werden
 * zeitgerecht berücksichtigt (α_eff = 1 − (1 − α)^Tage).
 */
export function weightTrend(entries: { date: string; weightKg: number }[]): TrendPoint[] {
  const sorted = [...entries].filter((e) => e.weightKg > 0).sort((a, b) => a.date.localeCompare(b.date));
  const out: TrendPoint[] = [];
  let trend: number | null = null;
  let lastIdx: number | null = null;
  for (const e of sorted) {
    const idx = dayIndex(e.date);
    if (trend === null || lastIdx === null) {
      trend = e.weightKg;
    } else {
      const gap = Math.max(1, idx - lastIdx);
      const a = 1 - (1 - TREND_ALPHA) ** gap;
      trend = trend + a * (e.weightKg - trend);
    }
    lastIdx = idx;
    out.push({ date: e.date, weightKg: e.weightKg, trendKg: Math.round(trend * 100) / 100 });
  }
  return out;
}

/** Trendbasierte Änderung pro Woche über die letzten `days` Tage. */
export function weeklyTrendChange(trend: TrendPoint[], days = 14): number | null {
  if (trend.length < 2) return null;
  const end = trend[trend.length - 1];
  const endIdx = dayIndex(end.date);
  const start = [...trend].reverse().find((t) => endIdx - dayIndex(t.date) >= days - 1) ?? null;
  if (!start) return null;
  const span = endIdx - dayIndex(start.date);
  if (span <= 0) return null;
  return Math.round(((end.trendKg - start.trendKg) / span) * 7 * 100) / 100;
}

export interface AdaptiveInput {
  records: DailyRecord[];
  currentTargetKcal: number;
  /** Bisher angenommener Verbrauch (Formel oder letzte adaptive Schätzung). */
  priorTdee: number;
  /** Geplante Gewichtsänderung kg/Woche des Ziels. */
  plannedWeeklyChangeKg: number;
  bmr: number;
}

export type AdaptiveStatus = "ok" | "insufficient_data";

export interface AdaptiveResult {
  status: AdaptiveStatus;
  reasons: string[];
  windowDays: number;
  loggedDays: number;
  weighIns: number;
  avgIntakeKcal: number | null;
  trendChangeKgPerWeek: number | null;
  estimatedTdee: number | null;
  suggestedTargetKcal: number | null;
  change: number | null;
  /** Änderungen ab 100 kcal muss der Nutzer bestätigen. */
  requiresConfirmation: boolean;
}

export const ADAPTIVE_RULES = {
  windowDays: 28,
  minSpanDays: 14,
  minLoggedShare: 0.8,
  minWeighIns: 8,
  /** Maximale Änderung des Ziels pro Anpassung. */
  maxStepKcal: 250,
  /** Gewichtung der neuen Schätzung gegenüber der bisherigen Annahme. */
  blend: 0.6,
  confirmThresholdKcal: 100,
} as const;

export function adaptiveEstimate(input: AdaptiveInput, today: string): AdaptiveResult {
  const end = dayIndex(today);
  const window = input.records.filter((r) => {
    const d = end - dayIndex(r.date);
    return d >= 0 && d < ADAPTIVE_RULES.windowDays;
  });
  const weights = window.filter((r) => r.weightKg !== null) as (DailyRecord & { weightKg: number })[];
  const logged = window.filter((r) => r.intakeKcal !== null) as (DailyRecord & { intakeKcal: number })[];
  const firstDay = window.length ? Math.min(...window.map((r) => dayIndex(r.date))) : end;
  const span = end - firstDay + 1;

  const reasons: string[] = [];
  if (span < ADAPTIVE_RULES.minSpanDays)
    reasons.push(`Mindestens ${ADAPTIVE_RULES.minSpanDays} Tage Daten nötig (aktuell ${span}).`);
  if (logged.length < Math.ceil(span * ADAPTIVE_RULES.minLoggedShare))
    reasons.push(`Ernährung an zu wenigen Tagen vollständig erfasst (${logged.length} von ${span}).`);
  if (weights.length < ADAPTIVE_RULES.minWeighIns)
    reasons.push(`Zu wenige Gewichtsmessungen (${weights.length}, mindestens ${ADAPTIVE_RULES.minWeighIns}).`);

  const trend = weightTrend(weights);
  const trendChange = weeklyTrendChange(trend, Math.min(span, ADAPTIVE_RULES.windowDays));
  const avgIntake = logged.length ? Math.round(logged.reduce((s, r) => s + r.intakeKcal, 0) / logged.length) : null;

  const base: AdaptiveResult = {
    status: "insufficient_data",
    reasons,
    windowDays: span,
    loggedDays: logged.length,
    weighIns: weights.length,
    avgIntakeKcal: avgIntake,
    trendChangeKgPerWeek: trendChange,
    estimatedTdee: null,
    suggestedTargetKcal: null,
    change: null,
    requiresConfirmation: false,
  };
  if (reasons.length || trendChange === null || avgIntake === null) {
    if (!reasons.length) reasons.push("Gewichtstrend noch nicht bestimmbar.");
    return base;
  }

  const balancePerDay = (trendChange * KCAL_PER_KG) / 7;
  const raw = avgIntake - balancePerDay;
  const estimated = roundTo(input.priorTdee + ADAPTIVE_RULES.blend * (raw - input.priorTdee), 10);
  const plannedAdj = (input.plannedWeeklyChangeKg * KCAL_PER_KG) / 7;
  let suggested = estimated + plannedAdj;
  const delta = suggested - input.currentTargetKcal;
  const step = Math.max(-ADAPTIVE_RULES.maxStepKcal, Math.min(ADAPTIVE_RULES.maxStepKcal, delta));
  suggested = Math.max(input.bmr, roundTo(input.currentTargetKcal + step, 10));
  const change = suggested - input.currentTargetKcal;

  return {
    ...base,
    status: "ok",
    estimatedTdee: estimated,
    suggestedTargetKcal: suggested,
    change,
    requiresConfirmation: Math.abs(change) >= ADAPTIVE_RULES.confirmThresholdKcal,
  };
}
