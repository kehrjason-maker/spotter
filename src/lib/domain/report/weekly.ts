/**
 * Wochenrückblick: Training, Volumen je Muskel, Ernährung und Gewicht einer Kalenderwoche.
 * Rein aus erfassten Daten. Fehlende Werte bleiben null und werden nicht geschätzt.
 */
import { addDays } from "../../dates";
import { MUSCLES, type Muscle } from "../muscles";
import { weightTrend } from "../nutrition/adaptive";
import { INDIRECT_WEIGHT, round1 } from "../training/volume";

export interface MuscleMap {
  primary: readonly Muscle[];
  secondary: readonly Muscle[];
}

/** Übung mit Anzahl Arbeitssätzen (erledigt oder geplant). */
export interface ExerciseSets {
  exerciseId: string;
  sets: number;
}

/** Effektive Sätze je Muskel: Hauptmuskel zählt voll, Hilfsmuskel zur Hälfte (wie im Planvolumen). */
export function effectiveSets(items: ExerciseSets[], lookup: (id: string) => MuscleMap | undefined): Map<Muscle, number> {
  const out = new Map<Muscle, number>();
  for (const it of items) {
    const ex = lookup(it.exerciseId);
    if (!ex || it.sets <= 0) continue;
    for (const m of ex.primary) out.set(m, (out.get(m) ?? 0) + it.sets);
    for (const m of ex.secondary) out.set(m, (out.get(m) ?? 0) + it.sets * INDIRECT_WEIGHT);
  }
  return out;
}

/** Direkte (Hauptmuskel) und indirekte (Hilfsmuskel, ungewichtet) Sätze je Muskel. */
export function directIndirectSets(items: ExerciseSets[], lookup: (id: string) => MuscleMap | undefined): Map<Muscle, { direct: number; indirect: number }> {
  const out = new Map<Muscle, { direct: number; indirect: number }>();
  const get = (m: Muscle) => out.get(m) ?? out.set(m, { direct: 0, indirect: 0 }).get(m)!;
  for (const it of items) {
    const ex = lookup(it.exerciseId);
    if (!ex || it.sets <= 0) continue;
    for (const m of ex.primary) get(m).direct += it.sets;
    for (const m of ex.secondary) get(m).indirect += it.sets;
  }
  return out;
}

export type VolumeStatus = "under" | "on" | "over" | "extra";

export interface VolumeRow {
  muscle: Muscle;
  actual: number;
  /** null, wenn kein Plan existiert */
  planned: number | null;
  status: VolumeStatus | null;
  /** Erledigte direkte und indirekte Sätze (ungewichtet), sofern bekannt */
  direct?: number;
  indirect?: number;
}

/** Ab diesem Anteil des Plans gilt das Volumen als erreicht. */
export const VOLUME_ON_TRACK_SHARE = 0.9;
/** Darüber deutlich mehr als geplant. */
export const VOLUME_OVER_SHARE = 1.25;

export function compareVolume(
  actual: Map<Muscle, number>,
  planned: Map<Muscle, number> | null,
  split?: Map<Muscle, { direct: number; indirect: number }>,
): VolumeRow[] {
  const rows: VolumeRow[] = [];
  for (const m of MUSCLES) {
    const a = round1(actual.get(m) ?? 0);
    const p = planned ? round1(planned.get(m) ?? 0) : null;
    if (a === 0 && !p) continue;
    let status: VolumeStatus | null = null;
    if (p !== null) {
      if (p === 0) status = "extra";
      else if (a < p * VOLUME_ON_TRACK_SHARE) status = "under";
      else if (a > p * VOLUME_OVER_SHARE) status = "over";
      else status = "on";
    }
    const sp = split?.get(m);
    rows.push({ muscle: m, actual: a, planned: p, status, ...(sp ? { direct: sp.direct, indirect: sp.indirect } : {}) });
  }
  return rows.sort((x, y) => (y.planned ?? y.actual) - (x.planned ?? x.actual) || y.actual - x.actual);
}

export interface FoodEntry {
  date: string;
  kcal: number | null;
  proteinG: number | null;
}

export interface NutritionWeek {
  /** Tage mit mindestens einem Eintrag */
  daysWithEntries: number;
  /** Tage, deren Einträge alle Kalorien haben (Basis für den Schnitt) */
  completeDays: number;
  avgKcal: number | null;
  /** Schnitt über Tage mit vollständigen Proteinangaben */
  avgProteinG: number | null;
  proteinDays: number;
  targetKcal: number | null;
  targetProteinG: number | null;
}

/** Ernährung eines Zeitraums ab `monday` (bzw. Starttag) über `days` Tage (Standard: eine Woche). */
export function nutritionWeek(entries: FoodEntry[], monday: string, target: { kcal: number; proteinG: number } | null, days = 7): NutritionWeek {
  const end = addDays(monday, days);
  const byDay = new Map<string, FoodEntry[]>();
  for (const e of entries) {
    if (e.date < monday || e.date >= end) continue;
    byDay.set(e.date, [...(byDay.get(e.date) ?? []), e]);
  }
  const kcalDays: number[] = [];
  const proteinDays: number[] = [];
  for (const list of byDay.values()) {
    if (list.every((e) => e.kcal !== null)) kcalDays.push(list.reduce((s, e) => s + (e.kcal ?? 0), 0));
    if (list.every((e) => e.proteinG !== null)) proteinDays.push(list.reduce((s, e) => s + (e.proteinG ?? 0), 0));
  }
  const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : null);
  return {
    daysWithEntries: byDay.size,
    completeDays: kcalDays.length,
    avgKcal: avg(kcalDays),
    avgProteinG: avg(proteinDays),
    proteinDays: proteinDays.length,
    targetKcal: target?.kcal ?? null,
    targetProteinG: target?.proteinG ?? null,
  };
}

export interface WeightWeek {
  weighIns: number;
  /** Trend am letzten Messtag der Woche */
  trendEndKg: number | null;
  /** Änderung des Trends gegenüber dem Ende der Vorwoche; null ohne Messung in beiden Wochen */
  changeKg: number | null;
}

/** Gewicht eines Zeitraums: Trendänderung gegenüber dem letzten Trendwert vor Beginn (höchstens `days` Tage davor). */
export function weightWeek(logs: { date: string; weightKg: number }[], monday: string, days = 7): WeightWeek {
  const end = addDays(monday, days);
  const trend = weightTrend(logs.filter((l) => l.date < end));
  const inWeek = trend.filter((t) => t.date >= monday);
  const before = trend.filter((t) => t.date < monday && t.date >= addDays(monday, -days)).at(-1) ?? null;
  const last = inWeek.at(-1) ?? null;
  return {
    weighIns: inWeek.length,
    trendEndKg: last ? round1(last.trendKg) : null,
    changeKg: last && before ? Math.round((last.trendKg - before.trendKg) * 100) / 100 : null,
  };
}
