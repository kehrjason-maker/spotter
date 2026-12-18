/**
 * Manuell erfasste Aktivitäten und verbrannte Kalorien (Ernährung 2.0).
 *
 * Kalorien kommen entweder von der Person selbst (z. B. von der Uhr abgelesen) oder werden aus
 * MET-Werten geschätzt. Quelle der MET-Werte: Ainsworth BE et al., 2011 Compendium of Physical
 * Activities, Med Sci Sports Exerc 43(8):1575–1581 (Codes in Klammern).
 *
 * Geschätzt wird nur der Mehrverbrauch über dem Ruheumsatz: (MET − 1) × kg × Stunden. Der Ruheumsatz
 * steckt schon im Kalorienziel; so wird er nicht doppelt gezählt.
 * Schritte allein ergeben keine Kalorienschätzung (keine belastbare Umrechnung ohne Tempo und Strecke).
 */

export const ACTIVITY_KINDS = ["walk", "run", "bike", "strength", "other", "steps"] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

export const ACTIVITY_LABELS_DE: Record<ActivityKind, string> = {
  walk: "Spaziergang",
  run: "Laufen",
  bike: "Radfahren",
  strength: "Krafttraining",
  other: "Sonstiges",
  steps: "Schritte",
};

/** MET-Werte je Art; null = keine Schätzung möglich. */
export const ACTIVITY_MET: Record<ActivityKind, { met: number; code: string; description: string } | null> = {
  walk: { met: 3.5, code: "17190", description: "Gehen, ca. 5 km/h, eben" },
  run: { met: 9.8, code: "12050", description: "Laufen, ca. 10 km/h" },
  bike: { met: 7.5, code: "01015", description: "Radfahren, allgemein" },
  strength: { met: 3.5, code: "02054", description: "Krafttraining, mehrere Übungen, 8–15 Wdh." },
  other: null,
  steps: null,
};

export interface ActivityLog {
  id: string;
  date: string;
  kind: ActivityKind;
  label: string | null;
  durationMin: number | null;
  distanceKm: number | null;
  steps: number | null;
  kcal: number | null;
  kcalMethod: "user" | "met" | null;
}

export const ACTIVITY_LIMITS = { maxMinutes: 1440, maxKm: 500, maxSteps: 200000, maxKcal: 10000, maxLabel: 60 } as const;

/** Geschätzter Mehrverbrauch in kcal oder null (keine MET-Angabe, kein Gewicht, keine Dauer). */
export function estimateActivityKcal(kind: ActivityKind, durationMin: number | null, weightKg: number | null): number | null {
  const m = ACTIVITY_MET[kind];
  if (!m || !durationMin || durationMin <= 0 || !weightKg || weightKg <= 0) return null;
  return Math.round((m.met - 1) * weightKg * (durationMin / 60));
}

export interface ActivityInput {
  kind: ActivityKind;
  label?: string | null;
  durationMin?: number | null;
  distanceKm?: number | null;
  steps?: number | null;
  /** Eigene Kalorienangabe; null = schätzen, falls möglich. */
  kcal?: number | null;
}

/** Prüft und vervollständigt eine Aktivität. Wirft bei ungültigen Angaben (deutsche Meldung). */
export function buildActivity(input: ActivityInput, meta: { id: string; date: string; weightKg: number | null }): ActivityLog {
  const n = (v: number | null | undefined) => (v === null || v === undefined || Number.isNaN(v) ? null : v);
  const durationMin = n(input.durationMin);
  const distanceKm = n(input.distanceKm);
  const steps = n(input.steps);
  const ownKcal = n(input.kcal);
  if (durationMin !== null && (durationMin < 1 || durationMin > ACTIVITY_LIMITS.maxMinutes)) throw new Error("Dauer zwischen 1 und 1440 Minuten.");
  if (distanceKm !== null && (distanceKm <= 0 || distanceKm > ACTIVITY_LIMITS.maxKm)) throw new Error("Strecke bitte zwischen 0 und 500 km.");
  if (steps !== null && (steps < 1 || steps > ACTIVITY_LIMITS.maxSteps || !Number.isInteger(steps))) throw new Error("Schritte bitte als ganze Zahl bis 200.000.");
  if (ownKcal !== null && (ownKcal < 0 || ownKcal > ACTIVITY_LIMITS.maxKcal)) throw new Error("Kalorien bitte zwischen 0 und 10.000.");
  if (input.kind === "steps" && steps === null) throw new Error("Bitte die Schrittzahl angeben.");
  if (input.kind !== "steps" && durationMin === null && distanceKm === null && steps === null && ownKcal === null) throw new Error("Bitte Dauer, Strecke, Schritte oder Kalorien angeben.");
  const label = input.label?.trim().slice(0, ACTIVITY_LIMITS.maxLabel) || null;
  const estimate = ownKcal === null ? estimateActivityKcal(input.kind, durationMin, meta.weightKg) : null;
  return {
    id: meta.id,
    date: meta.date,
    kind: input.kind,
    label,
    durationMin: durationMin === null ? null : Math.round(durationMin),
    distanceKm: distanceKm === null ? null : Math.round(distanceKm * 100) / 100,
    steps,
    kcal: ownKcal !== null ? Math.round(ownKcal) : estimate,
    kcalMethod: ownKcal !== null ? "user" : estimate !== null ? "met" : null,
  };
}

export interface ActivityDay {
  steps: number | null;
  distanceKm: number | null;
  kcal: number;
  /** Anzahl Aktivitäten ohne Kalorienangabe. */
  withoutKcal: number;
  count: number;
}

/** Tagessumme. Schritte/Strecke null, wenn nichts davon erfasst ist (nicht 0). */
export function summarizeActivities(list: ActivityLog[]): ActivityDay {
  const steps = list.filter((a) => a.steps !== null);
  const dist = list.filter((a) => a.distanceKm !== null);
  return {
    steps: steps.length ? steps.reduce((s, a) => s + (a.steps ?? 0), 0) : null,
    distanceKm: dist.length ? Math.round(dist.reduce((s, a) => s + (a.distanceKm ?? 0), 0) * 100) / 100 : null,
    kcal: list.reduce((s, a) => s + (a.kcal ?? 0), 0),
    withoutKcal: list.filter((a) => a.kcal === null && a.kind !== "steps").length,
    count: list.length,
  };
}
