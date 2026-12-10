/**
 * Importentwurf: Zwischenstand zwischen Quelle und gespeichertem Plan.
 *
 * - Ordnet Übungen zu (`matching.ts`).
 * - Übernimmt alle Angaben der Quelle unverändert. Pflichtwerte, die die Quelle nicht liefert
 *   (Sätze, Wiederholungen, Pause), setzt Spotter mit Standardwerten und markiert sie als
 *   „von Spotter ergänzt“. RIR bleibt unbekannt, wenn die Quelle nichts angibt.
 * - Berechnet die Vorschau (Tage, Übungen, Wochenvolumen) mit derselben Logik wie der Plan-Builder.
 */
import { getExercise } from "../exercises/catalog";
import { buildManualPlan, defaultPrescription, MANUAL_LIMITS, type ManualContext, type ManualDay } from "../training/manual";
import { normalizeGroups } from "../training/supersets";
import type { MuscleVolume, PlanIssue } from "../training/types";
import { importedExerciseName, matchExercise, type MatchResult } from "./matching";
import { normalize } from "../search/fuzzy";
import { IMPORT_SOURCE_LABELS_DE, type ImportedExercise, type ImportedPlan, type ImportSource } from "./types";

export type FilledField = "sets" | "reps" | "rest";

export const FILLED_LABELS_DE: Record<FilledField, string> = { sets: "Sätze", reps: "Wiederholungen", rest: "Pause" };

export interface DraftExercise {
  key: string;
  sourceName: string;
  match: MatchResult;
  exerciseId: string | null;
  sets: number;
  repMin: number;
  repMax: number;
  targetRir: number | null;
  restSeconds: number;
  warmupSets: number;
  supersetGroup: string | null;
  notes: string | null;
  startWeightKg: number | null;
  setStyle: "straight" | "dropset";
  /** Von Spotter ergänzte Werte (Quelle lieferte nichts). */
  filled: FilledField[];
  /** Umrechnungen und Hinweise zur Übernahme. */
  info: string[];
  removed: boolean;
}

export interface DraftDay {
  key: string;
  name: string;
  weekday: number | null;
  exercises: DraftExercise[];
}

export interface ImportDraft {
  source: ImportSource;
  sourceLabel: string;
  name: string;
  days: DraftDay[];
  /** Angaben, die die Quelle nicht enthielt. */
  missing: string[];
  /** Hinweise des Parsers. */
  notes: string[];
}

const GENERIC = { sets: 3, repMin: 8, repMax: 12, restSeconds: 90 };

function clampInt(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function rirFromRpe(rpe: number): number {
  return Math.min(5, Math.max(0, Math.round((10 - rpe) * 2) / 2));
}

function toDraftExercise(e: ImportedExercise, key: string): DraftExercise {
  const known = e.exerciseId && getExercise(e.exerciseId) ? e.exerciseId : null;
  const match: MatchResult = known
    ? { status: "matched", exerciseId: known, confidence: "high", reason: "Spotter-Übung", candidates: [{ exerciseId: known, score: 100, conflict: null }] }
    : matchExercise(e.name);
  const exerciseId = match.exerciseId;
  const base = exerciseId ? defaultPrescription(exerciseId) : { ...GENERIC, targetRir: 2, warmupSets: 0 };
  const filled: FilledField[] = [];
  const info: string[] = [];

  let sets = e.sets;
  if (sets === null || sets < 1) {
    sets = base.sets;
    filled.push("sets");
  } else if (sets > MANUAL_LIMITS.maxSets) {
    info.push(`${sets} Sätze in der Quelle – auf ${MANUAL_LIMITS.maxSets} begrenzt.`);
    sets = MANUAL_LIMITS.maxSets;
  }
  let repMin = e.repMin;
  let repMax = e.repMax ?? e.repMin;
  if (repMin === null || repMax === null) {
    repMin = base.repMin;
    repMax = base.repMax;
    filled.push("reps");
  }
  repMin = clampInt(repMin, 1, MANUAL_LIMITS.maxReps);
  repMax = clampInt(Math.max(repMax, repMin), 1, MANUAL_LIMITS.maxReps);

  let targetRir: number | null = null;
  if (e.rir !== null) targetRir = Math.min(5, Math.max(0, e.rir));
  else if (e.rpe !== null) {
    targetRir = rirFromRpe(e.rpe);
    info.push(`RPE ${String(e.rpe).replace(".", ",")} als RIR ${String(targetRir).replace(".", ",")} übernommen.`);
  } else if (e.failureSets > 0) {
    targetRir = 0;
    info.push("Bis zum Muskelversagen: Ziel-RIR 0.");
  }

  let restSeconds = e.restSeconds;
  if (restSeconds === null) {
    restSeconds = base.restSeconds;
    filled.push("rest");
  }
  restSeconds = clampInt(restSeconds, 0, 600);

  if (e.durationSeconds !== null && filled.includes("reps")) info.push(`Zeitvorgabe ${e.durationSeconds} s je Satz (im Training in Sekunden erfassen).`);
  if (e.dropSets > 0) info.push(e.dropSets === 1 ? "Mit Drop-Satz." : `${e.dropSets} Drop-Sätze.`);
  if (e.weightKg !== null) info.push(`Gewicht aus der Quelle: ${String(e.weightKg).replace(".", ",")} kg (Startwert, nur für dich).`);

  return {
    key,
    sourceName: e.name,
    match,
    exerciseId,
    sets,
    repMin,
    repMax,
    targetRir,
    restSeconds,
    warmupSets: clampInt(e.warmupSets ?? 0, 0, 4),
    supersetGroup: e.supersetKey,
    notes: e.notes,
    startWeightKg: e.weightKg !== null && e.weightKg > 0 && e.weightKg <= 1000 ? e.weightKg : null,
    setStyle: e.dropSets > 0 ? "dropset" : "straight",
    filled,
    info,
    removed: false,
  };
}

export function buildDraft(plan: ImportedPlan): ImportDraft {
  const notes = [...plan.notes];
  let days = plan.days;
  if (days.length > MANUAL_LIMITS.maxDays) {
    notes.push(`Die Quelle enthält ${days.length} Trainingstage; Spotter übernimmt höchstens ${MANUAL_LIMITS.maxDays}. Die übrigen wurden weggelassen.`);
    days = days.slice(0, MANUAL_LIMITS.maxDays);
  }
  const usedWeekdays = new Set<number>();
  const draftDays: DraftDay[] = days.map((d, di) => {
    let weekday = d.weekday;
    if (weekday !== null && usedWeekdays.has(weekday)) weekday = null;
    if (weekday !== null) usedWeekdays.add(weekday);
    const exercises = d.exercises.map((e, ei) => {
      const x = toDraftExercise(e, `d${di}e${ei}`);
      if (x.supersetGroup) x.supersetGroup = `imp${di}-${x.supersetGroup}`;
      return x;
    });
    let n = 0;
    return {
      key: `d${di}`,
      name: d.name?.trim() || `Tag ${di + 1}`,
      weekday,
      exercises: normalizeGroups(exercises, () => `imp${di}-n${n++}`),
    };
  });

  const all = draftDays.flatMap((d) => d.exercises);
  const count = (f: (e: DraftExercise) => boolean) => all.filter(f).length;
  const restFilled = count((e) => e.filled.includes("rest"));
  const setsFilled = count((e) => e.filled.includes("sets"));
  const repsFilled = count((e) => e.filled.includes("reps"));
  const rirUnknown = count((e) => e.targetRir === null);
  const flexible = draftDays.every((d) => d.weekday === null);
  // Kompakt: was unten eigens erklärt wird, steht nicht noch einmal in der Liste der fehlenden Angaben.
  const covered = new Set<string>([...(restFilled ? ["Pausenzeiten"] : []), ...(rirUnknown ? ["RIR/RPE"] : []), ...(flexible ? ["Wochentage"] : [])]);
  const rest = [...new Set(plan.unavailable)].filter((u) => !covered.has(u));
  const missing: string[] = [];
  if (rest.length) missing.push(`Nicht in der Quelle: ${rest.join(", ")}.`);
  if (setsFilled) missing.push(`Satzanzahl: Spotter-Standard bei ${setsFilled} Übung(en) (unterstrichen).`);
  if (repsFilled) missing.push(`Wiederholungen: Spotter-Standard bei ${repsFilled} Übung(en) (unterstrichen).`);
  if (restFilled) missing.push(`Pausen: Spotter-Standard bei ${restFilled} Übung(en) (unterstrichen).`);
  if (rirUnknown) missing.push(`Ziel-RIR: offen bei ${rirUnknown} Übung(en), legst du bei Bedarf selbst fest.`);
  if (flexible) missing.push("Wochentage: keine angegeben, Tage sind flexibel.");

  return {
    source: plan.source,
    sourceLabel: IMPORT_SOURCE_LABELS_DE[plan.source],
    name: (plan.name?.trim() || "Importierter Plan").slice(0, 80),
    days: draftDays,
    missing: [...new Set(missing)],
    notes,
  };
}

/** Für Vorschau-Berechnung: nur aktive, zugeordnete Übungen (neue eigene Übungen entstehen erst beim Speichern). */
export function draftToManualDays(draft: Pick<ImportDraft, "days">): ManualDay[] {
  return draft.days.map((d) => ({
    name: d.name,
    weekday: d.weekday,
    exercises: d.exercises
      .filter((e) => !e.removed && e.exerciseId)
      .map((e) => ({
        exerciseId: e.exerciseId!,
        sets: e.sets,
        repMin: e.repMin,
        repMax: e.repMax,
        targetRir: e.targetRir ?? 2,
        restSeconds: e.restSeconds,
        warmupSets: e.warmupSets,
        supersetGroup: e.supersetGroup,
      })),
  }));
}

export interface DraftSummary {
  days: number;
  exercises: number;
  weeklySets: number;
  matched: number;
  uncertain: number;
  /** Übungen ohne Zuordnung: werden beim Speichern als eigene Übung angelegt. */
  unresolved: number;
  /** Davon verschiedene Namen = Anzahl neuer eigener Übungen. */
  newCustom: string[];
  removed: number;
  volume: MuscleVolume[];
  issues: PlanIssue[];
  estimatedMinutes: number[];
}

export function summarizeDraft(draft: ImportDraft, ctx: ManualContext): DraftSummary {
  const active = draft.days.flatMap((d) => d.exercises.filter((e) => !e.removed));
  const plan = buildManualPlan(draftToManualDays(draft), ctx);
  // Ein Tag nur mit neuen eigenen Übungen ist nicht leer: sie entstehen erst beim Speichern.
  const reallyEmpty = new Set(draft.days.filter((d) => d.exercises.every((e) => e.removed)).map((d) => `${d.name} enthält keine Übungen.`));
  const issues = plan.issues.filter((i) => i.code !== "empty_day" || reallyEmpty.has(i.message));
  const open = active.filter((e) => !e.exerciseId);
  const newCustom = new Map<string, string>();
  for (const e of open) {
    const name = importedExerciseName(e.sourceName);
    if (!newCustom.has(normalize(name))) newCustom.set(normalize(name), name);
  }
  return {
    days: draft.days.length,
    exercises: active.length,
    weeklySets: active.reduce((s, e) => s + e.sets, 0),
    matched: active.filter((e) => e.exerciseId && e.match.status === "matched" && e.match.exerciseId === e.exerciseId && e.match.confidence === "high").length,
    uncertain: active.filter((e) => e.exerciseId && !(e.match.status === "matched" && e.match.exerciseId === e.exerciseId && e.match.confidence === "high")).length,
    unresolved: open.length,
    newCustom: [...newCustom.values()],
    removed: draft.days.flatMap((d) => d.exercises).filter((e) => e.removed).length,
    volume: plan.volume,
    issues,
    estimatedMinutes: plan.days.map((d) => d.estimatedMinutes),
  };
}

/** Kanonische Darstellung für die Erkennung doppelter Importe (gleicher Inhalt = gleicher Schlüssel). */
export function canonicalImport(plan: ImportedPlan): string {
  return JSON.stringify({
    s: plan.source,
    n: plan.name?.toLowerCase() ?? null,
    d: plan.days.map((d) => [d.name?.toLowerCase() ?? null, d.exercises.map((e) => [e.name.toLowerCase(), e.sets, e.repMin, e.repMax])]),
  });
}
