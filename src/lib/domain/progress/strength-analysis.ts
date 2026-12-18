/**
 * Kraftanalyse je Übung (Fortschritt → Kraft) – eine Quelle für Graph, Kennzahlen, Übersicht und Verlauf.
 *
 * Grundsätze:
 * - Nur erfasste Arbeits-, Top- und Back-off-Sätze (keine Aufwärm- oder Drop-Sätze, siehe `countsForRecords`).
 * - Das 1RM ist immer eine Schätzung (Epley inkl. RIR, nur bis 15 Wiederholungen; `estimateOneRepMax`).
 * - Verglichen wird nur dieselbe Übung. Es gibt keine Werte über mehrere Übungen hinweg.
 * - Veränderungen und Trends nur aus vergleichbaren Einheiten (nicht abgebrochen, keine Entlastungswoche)
 *   und erst ab `TREND_MIN_SESSIONS` solcher Einheiten. Fehlt etwas, ist der Wert null („zu wenige Daten“).
 * - Plateau-Erkennung mit denselben Regeln wie die Progressionsempfehlung (`classifyTrend`):
 *   eine einzelne schwächere Einheit gilt als Tagesform, nicht als Rückgang.
 */
import { addDays, formatDecimalDe, formatNumberDe } from "../../dates";
import { classifyTrend, estimateOneRepMax, TREND_MIN_SESSIONS, type TrendAnalysis, type TrendState } from "../progression/engine";
import { countsForProgression, countsForRecords } from "../workout/sets";
import { normalize } from "../search/fuzzy";
import type { Muscle } from "../muscles";

/** Erfassungsart für die Analyse: mit Zusatzlast, nur Körpergewicht oder mit Unterstützung (weniger = schwerer). */
export type StrengthKind = "load" | "bodyweight" | "assisted";
export type StrengthMetric = "e1rm" | "weight" | "reps" | "volume";
export type StrengthRange = "1m" | "3m" | "6m" | "1y" | "all";

export const STRENGTH_RANGES: { value: StrengthRange; label: string; long: string; days: number | null }[] = [
  { value: "1m", label: "1M", long: "1 Monat", days: 30 },
  { value: "3m", label: "3M", long: "3 Monate", days: 91 },
  { value: "6m", label: "6M", long: "6 Monate", days: 182 },
  { value: "1y", label: "1J", long: "1 Jahr", days: 365 },
  { value: "all", label: "Gesamt", long: "Gesamt", days: null },
];

export const METRIC_INFO: Record<StrengthMetric, { label: string; short: string; unit: "kg" | "Wdh." }> = {
  e1rm: { label: "Geschätztes 1RM", short: "1RM", unit: "kg" },
  weight: { label: "Maximales Gewicht", short: "Gewicht", unit: "kg" },
  reps: { label: "Max. Wiederholungen in einem Satz", short: "Wdh.", unit: "Wdh." },
  volume: { label: "Trainingsvolumen", short: "Volumen", unit: "kg" },
};

/** Ein erfasster Satz (nur Arbeits-, Top- und Back-off-Sätze). */
export interface StrengthSet {
  weightKg: number;
  reps: number;
  rir: number | null;
  type: string;
}

export interface StrengthSession {
  id: string;
  /** Lokales Datum YYYY-MM-DD */
  date: string;
  aborted: boolean;
  deload: boolean;
  sets: StrengthSet[];
}

export interface StrengthExercise {
  id: string;
  name: string;
  kind: StrengthKind;
  /** Filtergruppen (siehe FILTER_GROUPS) */
  groups: FilterGroup[];
  pinned: boolean;
  /** Älteste zuerst */
  sessions: StrengthSession[];
}

export type PrKind = "e1rm" | "weight" | "reps";

export interface SessionPoint {
  id: string;
  date: string;
  aborted: boolean;
  deload: boolean;
  /** Bestes geschätztes 1RM der Einheit (nur mit Zusatzlast) */
  e1rm: number | null;
  /** Schwerstes Gewicht (nur mit Zusatzlast) */
  weight: number | null;
  /** Meiste Wiederholungen in einem Satz */
  reps: number;
  /** Mit Zusatzlast: Summe Gewicht × Wiederholungen; sonst Summe der Wiederholungen */
  volume: number;
  /** Bester Satz der Einheit (höchstes 1RM, sonst schwerster bzw. meiste Wiederholungen) */
  best: StrengthSet & { e1rm: number | null };
  /** Neue persönliche Bestleistung gegenüber allen früheren Einheiten (die erste Einheit zählt nicht) */
  prs: PrKind[];
  sets: StrengthSet[];
}

// ───────────────────────── Filter ─────────────────────────

export type FilterGroup = "chest" | "back" | "shoulders" | "arms" | "legs" | "core";

export const FILTER_GROUPS: { value: FilterGroup; label: string; muscles: readonly Muscle[] }[] = [
  { value: "chest", label: "Brust", muscles: ["chest"] },
  { value: "back", label: "Rücken", muscles: ["lats", "upper_back", "lower_back"] },
  { value: "shoulders", label: "Schultern", muscles: ["front_delts", "side_delts", "rear_delts"] },
  { value: "arms", label: "Arme", muscles: ["biceps", "triceps", "forearms"] },
  { value: "legs", label: "Beine", muscles: ["quads", "hamstrings", "glutes", "calves", "adductors"] },
  { value: "core", label: "Bauch", muscles: ["abs"] },
];

export function filterGroupsOf(primary: readonly Muscle[]): FilterGroup[] {
  return FILTER_GROUPS.filter((g) => g.muscles.some((m) => primary.includes(m))).map((g) => g.value);
}

/** Suchtext ohne Groß-/Kleinschreibung und Umlaute („drücken“, „druecken“ und „drucken“ sind gleich). */
const fold = (t: string) => normalize(t).replace(/ae/g, "a").replace(/oe/g, "o").replace(/ue/g, "u");

/** Suche und Muskelfilter für die Übungsauswahl; angepinnte zuerst, dann zuletzt trainierte. */
export function pickerList<T extends { name: string; groups: FilterGroup[]; pinned: boolean; lastDate: string }>(items: T[], query: string, group: FilterGroup | null): T[] {
  const q = fold(query);
  const words = q ? q.split(" ") : [];
  return items
    .filter((e) => (group ? e.groups.includes(group) : true))
    .filter((e) => {
      if (!words.length) return true;
      const n = fold(e.name);
      return words.every((w) => n.includes(w));
    })
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.lastDate.localeCompare(a.lastDate) || a.name.localeCompare(b.name, "de"));
}

// ───────────────────────── Einheiten ─────────────────────────

const EPS = 1e-9;
const round1 = (n: number) => Math.round(n * 10) / 10;

export function metricsFor(kind: StrengthKind, points: SessionPoint[]): StrengthMetric[] {
  if (kind !== "load") return ["reps", "volume"];
  return points.some((p) => p.e1rm !== null) ? ["e1rm", "weight", "reps", "volume"] : ["weight", "reps", "volume"];
}

/** Erste Kennzahl einer Übung: 1RM, wenn schätzbar, sonst Gewicht bzw. Wiederholungen. */
export function primaryMetric(kind: StrengthKind, points: SessionPoint[]): StrengthMetric {
  return metricsFor(kind, points)[0];
}

export function metricLabel(metric: StrengthMetric, kind: StrengthKind): string {
  if (metric === "volume" && kind !== "load") return "Wiederholungen gesamt";
  return METRIC_INFO[metric].label;
}

export function metricUnit(metric: StrengthMetric, kind: StrengthKind): "kg" | "Wdh." {
  return metric === "volume" && kind !== "load" ? "Wdh." : METRIC_INFO[metric].unit;
}

export function metricValue(p: SessionPoint, metric: StrengthMetric): number | null {
  return p[metric];
}

/** Kennzahlen je Einheit (älteste zuerst) inkl. Bestleistungen gegenüber allen früheren Einheiten. */
export function sessionPoints(sessions: StrengthSession[], kind: StrengthKind): SessionPoint[] {
  const sorted = [...sessions].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const load = kind === "load";
  let bestE1rm: number | null = null;
  let bestWeight: number | null = null;
  let bestReps: number | null = null;
  let seen = false;
  const out: SessionPoint[] = [];
  for (const s of sorted) {
    const sets = s.sets.filter((x) => countsForRecords(x.type) && x.reps > 0);
    if (!sets.length) continue;
    let e1rm: number | null = null;
    let best: SessionPoint["best"] | null = null;
    for (const x of sets) {
      const e = load ? estimateOneRepMax(x.weightKg, x.reps, x.rir) : null;
      if (e !== null && (e1rm === null || e > e1rm)) e1rm = e;
    }
    for (const x of sets) {
      const e = load ? estimateOneRepMax(x.weightKg, x.reps, x.rir) : null;
      const better =
        !best ||
        (e1rm !== null
          ? e !== null && e > (best.e1rm ?? -1)
          : load
            ? x.weightKg > best.weightKg || (x.weightKg === best.weightKg && x.reps > best.reps)
            : kind === "assisted"
              ? x.reps > best.reps || (x.reps === best.reps && x.weightKg < best.weightKg)
              : x.reps > best.reps);
      if (better) best = { ...x, e1rm: e };
    }
    const weight = load ? Math.max(...sets.map((x) => x.weightKg)) : null;
    const reps = Math.max(...sets.map((x) => x.reps));
    const volume = load ? round1(sets.reduce((n, x) => n + x.weightKg * x.reps, 0)) : sets.reduce((n, x) => n + x.reps, 0);
    const prs: PrKind[] = [];
    if (!s.deload) {
      if (seen) {
        if (load && e1rm !== null && bestE1rm !== null && e1rm > bestE1rm + EPS) prs.push("e1rm");
        if (load && weight !== null && weight > 0 && bestWeight !== null && weight > bestWeight + EPS) prs.push("weight");
        if (kind === "bodyweight" && bestReps !== null && reps > bestReps) prs.push("reps");
      }
      seen = true;
    }
    if (e1rm !== null && (bestE1rm === null || e1rm > bestE1rm)) bestE1rm = e1rm;
    if (weight !== null && weight > 0 && (bestWeight === null || weight > bestWeight)) bestWeight = weight;
    if (bestReps === null || reps > bestReps) bestReps = reps;
    out.push({ id: s.id, date: s.date, aborted: s.aborted, deload: s.deload, e1rm, weight: weight && weight > 0 ? weight : null, reps, volume, best: best!, prs, sets });
  }
  return out;
}

// ───────────────────────── Zeiträume & Kennzahlen ─────────────────────────

export function rangeStart(range: StrengthRange, today: string): string | null {
  const days = STRENGTH_RANGES.find((r) => r.value === range)?.days ?? null;
  return days === null ? null : addDays(today, -(days - 1));
}

/** Für Vergleiche: nicht abgebrochen, keine Entlastungswoche. */
export const isComparable = (p: SessionPoint) => !p.aborted && !p.deload;

/** Punkte für den Graphen im Zeitraum (abgebrochene Einheiten ausgenommen, Entlastung bleibt sichtbar). */
export function chartPoints(points: SessionPoint[], metric: StrengthMetric, range: StrengthRange, today: string): SessionPoint[] {
  const from = rangeStart(range, today);
  return points.filter((p) => !p.aborted && (from === null || p.date >= from) && metricValue(p, metric) !== null);
}

export interface ValueAt {
  value: number;
  date: string;
}

export interface StrengthStats {
  /** Jüngste vergleichbare Einheit im Zeitraum */
  current: ValueAt | null;
  /** Persönlicher Rekord über die gesamte Historie */
  record: ValueAt | null;
  /** Erste vs. letzte vergleichbare Einheit im Zeitraum (ab TREND_MIN_SESSIONS Einheiten) */
  change: { abs: number; pct: number | null; from: string; to: string; sessions: number } | null;
  /** Bestwert im Zeitraum vs. Bestwert im gleich langen Zeitraum davor (je mind. 2 Einheiten; nicht bei „Gesamt“) */
  previous: { abs: number; pct: number | null; current: number; before: number } | null;
  /** Vergleichbare Einheiten im Zeitraum */
  sessions: number;
}

/** Mindestzahl vergleichbarer Einheiten je Zeitraum für den Vergleich mit dem Vorzeitraum. */
export const PREVIOUS_MIN_SESSIONS = 2;

const pct = (to: number, from: number) => (from > 0 ? Math.round(((to - from) / from) * 1000) / 10 : null);

export function strengthStats(points: SessionPoint[], metric: StrengthMetric, range: StrengthRange, today: string): StrengthStats {
  const from = rangeStart(range, today);
  const valued = points.filter((p) => metricValue(p, metric) !== null);
  const comparable = valued.filter(isComparable);
  const inRange = comparable.filter((p) => from === null || p.date >= from);
  const v = (p: SessionPoint) => metricValue(p, metric) as number;

  let record: ValueAt | null = null;
  for (const p of valued.filter((x) => !x.deload)) if (!record || v(p) > record.value) record = { value: v(p), date: p.date };

  const last = inRange.at(-1);
  const current = last ? { value: v(last), date: last.date } : null;

  let change: StrengthStats["change"] = null;
  if (inRange.length >= TREND_MIN_SESSIONS) {
    const first = inRange[0];
    change = { abs: round1(v(last!) - v(first)), pct: pct(v(last!), v(first)), from: first.date, to: last!.date, sessions: inRange.length };
  }

  let previous: StrengthStats["previous"] = null;
  const days = STRENGTH_RANGES.find((r) => r.value === range)?.days ?? null;
  if (from !== null && days !== null) {
    const prevFrom = addDays(from, -days);
    const before = comparable.filter((p) => p.date >= prevFrom && p.date < from);
    if (inRange.length >= PREVIOUS_MIN_SESSIONS && before.length >= PREVIOUS_MIN_SESSIONS) {
      const cur = Math.max(...inRange.map(v));
      const prev = Math.max(...before.map(v));
      previous = { abs: round1(cur - prev), pct: pct(cur, prev), current: cur, before: prev };
    }
  }
  return { current, record, change, previous, sessions: inRange.length };
}

// ───────────────────────── Verlauf & Plateau ─────────────────────────

/**
 * Leistungsentwicklung der jüngsten vergleichbaren Einheiten (höchstens 8):
 * - Mit Zusatzlast: bestes geschätztes 1RM aus Arbeits- und Top-Sätzen (Gewicht, Wiederholungen und RIR).
 * - Körpergewicht: meiste Wiederholungen + RIR in einem Satz.
 * - Unterstützt: wie Körpergewicht, aber nur Einheiten mit derselben Unterstützung wie zuletzt.
 */
export function strengthTrend(points: SessionPoint[], kind: StrengthKind): TrendAnalysis {
  const comparable = points.filter(isComparable).reverse();
  if (kind === "load") {
    const series = comparable
      .map((p) => {
        let best: number | null = null;
        for (const x of p.sets) {
          if (!countsForProgression(x.type)) continue;
          const e = estimateOneRepMax(x.weightKg, x.reps, x.rir);
          if (e !== null && (best === null || e > best)) best = e;
        }
        return best;
      })
      .filter((e): e is number => e !== null);
    return classifyTrend(series);
  }
  const capacity = (p: SessionPoint) => Math.max(...p.sets.filter((x) => countsForProgression(x.type)).map((x) => x.reps + Math.max(0, x.rir ?? 0)), 0);
  let list = comparable.filter((p) => capacity(p) > 0);
  if (kind === "assisted" && list.length) {
    const assist = (p: SessionPoint) => Math.min(...p.sets.map((x) => x.weightKg));
    const latest = assist(list[0]);
    list = list.filter((p) => Math.abs(assist(p) - latest) < EPS);
  }
  return classifyTrend(list.map(capacity), "reps");
}

export type Tone = "up" | "neutral" | "down";

/** Bewertung einer Veränderung in Prozent: ±1 % gilt als gleich. Rot nur bei bestätigtem Rückgang. */
export function changeTone(pctValue: number | null, trend: TrendState | null): Tone {
  if (pctValue === null || Math.abs(pctValue) < 1) return "neutral";
  if (pctValue > 0) return "up";
  return trend === "declining" ? "down" : "neutral";
}

export const TREND_TEXT: Record<TrendState, { title: string; tone: Tone }> = {
  progressing: { title: "Fortschritt", tone: "up" },
  fluctuation: { title: "Stabil", tone: "neutral" },
  bad_day: { title: "Tagesform", tone: "neutral" },
  stagnation: { title: "Plateau", tone: "neutral" },
  declining: { title: "Rückgang", tone: "down" },
  insufficient_data: { title: "Zu wenige Daten", tone: "neutral" },
};

// ───────────────────────── Übersicht ─────────────────────────

export interface OverviewRow {
  id: string;
  metric: StrengthMetric;
  current: ValueAt | null;
  changePct: number | null;
  tone: Tone;
  /** Werte für den Mini-Graphen im Zeitraum (älteste zuerst) */
  spark: number[];
  /** Die jüngste Einheit war eine neue Bestleistung */
  pr: boolean;
  lastDate: string;
}

export function overviewRow(ex: Pick<StrengthExercise, "id" | "kind">, points: SessionPoint[], range: StrengthRange, today: string): OverviewRow | null {
  if (!points.length) return null;
  const metric = primaryMetric(ex.kind, points);
  const stats = strengthStats(points, metric, range, today);
  const trend = strengthTrend(points, ex.kind);
  const pctValue = stats.change?.pct ?? null;
  const latest = points.at(-1)!;
  return {
    id: ex.id,
    metric,
    current: stats.current ?? (() => {
      const p = points.filter((x) => metricValue(x, metric) !== null).at(-1);
      return p ? { value: metricValue(p, metric)!, date: p.date } : null;
    })(),
    changePct: pctValue,
    tone: changeTone(pctValue, trend.state),
    spark: chartPoints(points, metric, range, today).map((p) => metricValue(p, metric)!),
    pr: latest.prs.length > 0,
    lastDate: latest.date,
  };
}

// ───────────────────────── Darstellung ─────────────────────────

/** Wert mit Einheit, z. B. „101,3 kg“, „12.340 kg“, „9 Wdh.“. */
export function formatMetric(value: number, metric: StrengthMetric, kind: StrengthKind): string {
  const unit = metricUnit(metric, kind);
  if (unit === "Wdh.") return `${formatNumberDe(Math.round(value))} Wdh.`;
  return metric === "volume" ? `${formatNumberDe(Math.round(value))} kg` : `${formatDecimalDe(value, 1)} kg`;
}

/** Vorzeichenbehaftete Veränderung, z. B. „+2,5 kg“, „−3 Wdh.“, „±0 kg“. */
export function formatDelta(value: number, metric: StrengthMetric, kind: StrengthKind): string {
  const sign = value > 0 ? "+" : value < 0 ? "−" : "±";
  return sign + formatMetric(Math.abs(value), metric, kind);
}

export function formatPct(value: number): string {
  const sign = value > 0 ? "+" : value < 0 ? "−" : "±";
  return `${sign}${formatDecimalDe(Math.abs(value), 1)} %`;
}

/** Satz als Text: „80 kg × 8“, Körpergewicht „8 Wdh.“, Unterstützung „−20 kg × 8“. */
export function formatSet(set: { weightKg: number; reps: number }, kind: StrengthKind): string {
  if (kind === "assisted") return set.weightKg > 0 ? `−${formatDecimalDe(set.weightKg)} kg × ${set.reps}` : `${set.reps} Wdh.`;
  if (set.weightKg <= 0) return `${set.reps} Wdh.`;
  return `${formatDecimalDe(set.weightKg)} kg × ${set.reps}`;
}
