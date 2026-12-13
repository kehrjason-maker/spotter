/**
 * Laufendes Workout als reines Datenmodell (offline-fähig, clientseitig gespeichert).
 *
 * Alle Änderungen sind reine Funktionen: (Workout, Aktion) → neues Workout.
 * IDs werden clientseitig erzeugt, damit die Synchronisation idempotent ist.
 * Status und Erfüllungsgrad kommen ausschließlich aus `deriveWorkoutStatus`.
 */
import type { TrainingContext } from "../exercises/alternatives";
import { invalidSetFields, isValidSetValue } from "./set-input";
import { loadModeOf } from "../exercises/load-mode";
import { deriveWorkoutStatus, type WorkoutStatusResult } from "./status";
import { groupLabels, normalizeGroups, toggleGroup } from "../training/supersets";
import { isDoneWorkingSet, isNumberedSet, type SetType } from "./sets";

export type { SetType } from "./sets";

export interface WorkoutSet {
  id: string;
  type: SetType;
  /** null = Körpergewicht bzw. nicht angegeben */
  weightKg: number | null;
  reps: number | null;
  rir: number | null;
  /** Gehaltene Dauer bei Halteübungen (z. B. Plank); fehlt bei älteren Ständen. */
  durationSeconds?: number | null;
  /** Zeitpunkt der Erledigung; null = noch offen */
  completedAt: string | null;
}

/** Leistung eines Satzes der letzten Einheit („Letztes Mal“). */
export interface PreviousSet {
  weightKg: number | null;
  reps: number;
  durationSeconds?: number | null;
  /** Satztyp der früheren Einheit (fehlt bei älteren Ständen = Arbeitssatz). */
  type?: SetType;
}

export interface ExercisePlan {
  sets: number;
  repMin: number;
  repMax: number;
  targetRir: number | null;
  restSeconds: number;
}

export interface Recommendation {
  id: string;
  kind: string;
  reason: string;
  targets: { weightKg: number | null; reps: number }[];
}

export interface WorkoutExercise {
  id: string;
  exerciseId: string;
  /** Verweis auf die geplante Übung (bleibt beim Ersetzen erhalten). */
  plannedExerciseId: string | null;
  plan: ExercisePlan | null;
  /** Letzte Leistung zur Orientierung, z. B. [{80, 8}, …] */
  previous: PreviousSet[];
  recommendation: Recommendation | null;
  skipped: boolean;
  notes: string;
  /** Gleiche Kennung = Supersatz (direkt aufeinanderfolgende Übungen, Pause erst nach der Runde). */
  supersetGroup?: string | null;
  sets: WorkoutSet[];
}

/** Eigene, dauerhafte Einstellungen je Übung (unabhängig vom Plan). */
export interface ExercisePref {
  restSeconds: number | null;
  note: string | null;
  /** Eigene kleinste Gewichtsstufe (kg) für Empfehlungen; null/fehlend = Standard der Übung. */
  incrementKg?: number | null;
}

/** Lokaler Kontext eines Trainings: Ausstattung/Einschränkungen und eigene Übungseinstellungen. */
export type WorkoutContext = TrainingContext & { exercisePrefs?: Record<string, ExercisePref> };

export interface Workout {
  id: string;
  name: string;
  planVersionId: string | null;
  trainingDayId: string | null;
  isSpontaneous: boolean;
  scheduledDate: string | null;
  startedAt: string;
  finishedAt: string | null;
  abortedByUser: boolean;
  notes: string;
  /** Summe abgeschlossener Trainingspausen in Sekunden (wird synchronisiert). */
  pausedSeconds?: number;
  /** Beginn der laufenden Trainingspause; null = Training läuft (wird synchronisiert). */
  pausedAt?: string | null;
  exercises: WorkoutExercise[];
  /** Letzte lokale Änderung (Konfliktauflösung beim Sync: neuere Änderung gewinnt). */
  updatedAt: string;
  /** Ende der laufenden Satzpause (nur UI, wird nicht synchronisiert). */
  restEndsAt: string | null;
  /** Verbleibende Sekunden einer angehaltenen Satzpause (nur UI). */
  restPausedSeconds?: number | null;
  /**
   * Gesetzt, wenn ein bereits gespeichertes Training nachträglich korrigiert wird.
   * Das ursprüngliche Ende bleibt erhalten; gespeichert wird nur explizit.
   */
  editOf?: { finishedAt: string } | null;
  /** Ausstattung/Einschränkungen für passende Alternativen (nur lokal, wird nicht synchronisiert). */
  context?: WorkoutContext | null;
}

export interface TemplateExercise {
  exerciseId: string;
  plannedExerciseId: string | null;
  plan: ExercisePlan | null;
  warmupSets: number;
  previous: PreviousSet[];
  recommendation: Recommendation | null;
  supersetGroup?: string | null;
}

export interface WorkoutTemplate {
  name: string;
  planVersionId: string | null;
  trainingDayId: string | null;
  scheduledDate: string | null;
  exercises: TemplateExercise[];
  context?: WorkoutContext | null;
}

export type IdFn = () => string;

/** Vorbelegung eines Satzes: Empfehlung > letzte Leistung > leer. */
function prefill(ex: TemplateExercise, index: number): Pick<WorkoutSet, "weightKg" | "reps" | "durationSeconds"> {
  const numbered = ex.previous.filter((p) => !p.type || isNumberedSet(p.type));
  const prev = numbered[index] ?? numbered.at(-1);
  if (loadModeOf(ex.exerciseId) === "time") return { weightKg: prev?.weightKg ?? null, reps: null, durationSeconds: prev?.durationSeconds ?? null };
  const rec = ex.recommendation?.targets[index] ?? ex.recommendation?.targets.at(-1);
  if (rec) return { weightKg: rec.weightKg, reps: rec.reps };
  if (prev) return { weightKg: prev.weightKg, reps: prev.reps };
  return { weightKg: null, reps: null };
}

export function createWorkout(template: WorkoutTemplate, opts: { id: IdFn; now: string; spontaneous?: boolean }): Workout {
  return {
    id: opts.id(),
    name: template.name,
    planVersionId: template.planVersionId,
    trainingDayId: template.trainingDayId,
    isSpontaneous: opts.spontaneous ?? template.trainingDayId === null,
    scheduledDate: template.scheduledDate,
    startedAt: opts.now,
    finishedAt: null,
    abortedByUser: false,
    notes: "",
    updatedAt: opts.now,
    restEndsAt: null,
    context: template.context ?? null,
    exercises: normalizeSupersets(template.exercises.map((ex) => templateToExercise(ex, opts.id)), opts.id),
  };
}

/**
 * Aufwärmsätze als Rampe zum ersten Arbeitsgewicht (übliche Praxis: wenige Wiederholungen,
 * steigende Last, keine Ermüdung). Nur ein Vorschlag aus dem eigenen Arbeitsgewicht;
 * ohne bekanntes Arbeitsgewicht bleiben die Felder leer.
 */
export function warmupRamp(workWeightKg: number | null, count: number, incrementKg = 2.5): { weightKg: number | null; reps: number | null }[] {
  const table: Record<number, number[]> = { 1: [0.6], 2: [0.5, 0.75], 3: [0.4, 0.6, 0.8], 4: [0.4, 0.55, 0.7, 0.85] };
  const pcts = table[Math.min(4, count)] ?? [];
  const step = incrementKg > 0 ? incrementKg : 2.5;
  const out = Array.from({ length: count }, (_, i) => {
    const pct = pcts[Math.min(i, pcts.length - 1)];
    if (!workWeightKg || workWeightKg <= 0 || pct === undefined) return { weightKg: null, reps: null };
    const w = Math.round((workWeightKg * pct) / step) * step;
    return { weightKg: w > 0 ? Math.round(w * 100) / 100 : null, reps: pct <= 0.5 ? 8 : pct <= 0.65 ? 5 : pct <= 0.8 ? 3 : 2 };
  });
  return out;
}

function templateToExercise(ex: TemplateExercise, id: IdFn): WorkoutExercise {
  const workingCount = ex.plan?.sets ?? Math.max(1, ex.previous.filter((p) => !p.type || isNumberedSet(p.type)).length || 3);
  const numberedPrev = ex.previous.filter((p) => !p.type || isNumberedSet(p.type));
  const working: WorkoutSet[] = Array.from({ length: workingCount }, (_, i) => {
    // Top-/Back-off-Struktur der letzten Einheit beibehalten; Back-off-Sätze mit der letzten Leistung vorbelegen.
    const prevType = numberedPrev[i]?.type;
    const type: SetType = prevType === "top" || prevType === "backoff" ? prevType : "working";
    const values =
      type === "backoff" && loadModeOf(ex.exerciseId) !== "time"
        ? { weightKg: numberedPrev[i].weightKg, reps: numberedPrev[i].reps }
        : prefill(ex, i);
    return { id: id(), type, ...values, rir: null, completedAt: null };
  });
  const mode = loadModeOf(ex.exerciseId);
  const ramp = mode === "load" ? warmupRamp(working[0]?.weightKg ?? null, ex.warmupSets) : [];
  const warmups: WorkoutSet[] = Array.from({ length: ex.warmupSets }, (_, i) => ({
    id: id(),
    type: "warmup",
    weightKg: ramp[i]?.weightKg ?? null,
    reps: ramp[i]?.reps ?? null,
    rir: null,
    completedAt: null,
  }));
  return {
    id: id(),
    exerciseId: ex.exerciseId,
    plannedExerciseId: ex.plannedExerciseId,
    plan: ex.plan,
    previous: ex.previous,
    recommendation: ex.recommendation,
    skipped: false,
    notes: "",
    supersetGroup: ex.supersetGroup ?? null,
    sets: [...warmups, ...working],
  };
}

// ───────────────────────── Aktionen ─────────────────────────

export type WorkoutAction =
  | { type: "updateSet"; exerciseId: string; setId: string; patch: Partial<Pick<WorkoutSet, "weightKg" | "reps" | "rir" | "durationSeconds" | "type">> }
  | { type: "toggleSet"; exerciseId: string; setId: string }
  /** Abhaken: idempotent, ein zweiter (Doppel-)Klick ändert nichts. */
  | { type: "completeSet"; exerciseId: string; setId: string }
  /** Eigene Aktion zum Wiedereröffnen eines abgehakten Satzes. */
  | { type: "reopenSet"; exerciseId: string; setId: string }
  | { type: "addSet"; exerciseId: string }
  | { type: "removeSet"; exerciseId: string; setId: string }
  | { type: "skipExercise"; exerciseId: string; skipped: boolean }
  | { type: "replaceExercise"; exerciseId: string; newExerciseId: string; previous: WorkoutExercise["previous"] }
  | { type: "addExercise"; newExerciseId: string; previous: WorkoutExercise["previous"] }
  | { type: "removeExercise"; exerciseId: string }
  | { type: "moveExercise"; exerciseId: string; direction: -1 | 1 }
  | { type: "setNotes"; notes: string }
  | { type: "setExerciseNotes"; exerciseId: string; notes: string }
  | { type: "startRest"; seconds: number }
  | { type: "adjustRest"; seconds: number }
  | { type: "stopRest" }
  | { type: "pauseRest" }
  | { type: "resumeRest" }
  | { type: "toggleSuperset"; exerciseId: string }
  | { type: "setExercisePref"; exerciseId: string; pref: ExercisePref }
  | { type: "pauseWorkout" }
  | { type: "resumeWorkout" }
  | { type: "finish"; aborted?: boolean };

export interface ActionContext {
  id: IdFn;
  now: string;
}

const DEFAULT_REST = 90;

/** Pause nach einem Satz: eigene Standardpause > Planvorgabe > 90 s. */
export function restSecondsFor(ex: WorkoutExercise, prefs?: Record<string, ExercisePref> | null): number {
  return prefs?.[ex.exerciseId]?.restSeconds ?? ex.plan?.restSeconds ?? DEFAULT_REST;
}

/**
 * Supersätze gelten nur für direkt aufeinanderfolgende Übungen. Einzelne Übungen verlieren die Gruppe,
 * eine wieder auftauchende Gruppe (nach Umsortieren) bekommt eine neue Kennung.
 */
export function normalizeSupersets(list: WorkoutExercise[], id: IdFn): WorkoutExercise[] {
  return normalizeGroups(list, id);
}

/** Anzeige „A1“, „A2“, „B1“ … für Übungen in Supersätzen (Reihenfolge im Training). */
export function supersetLabels(w: Pick<Workout, "exercises">): Map<string, string> {
  const labels = groupLabels(w.exercises);
  return new Map(w.exercises.flatMap((e, i) => (labels[i] ? [[e.id, labels[i]] as [string, string]] : [])));
}

/** Folgt im Supersatz noch eine Übung mit offenem Arbeitssatz? Dann gibt es nach diesem Satz keine Pause. */
function nextInSuperset(w: Workout, exerciseId: string): WorkoutExercise | null {
  const i = w.exercises.findIndex((e) => e.id === exerciseId);
  const g = w.exercises[i]?.supersetGroup;
  if (!g) return null;
  for (let j = i + 1; j < w.exercises.length && w.exercises[j].supersetGroup === g; j++) {
    const e = w.exercises[j];
    if (!e.skipped && e.sets.some((s) => s.type !== "warmup" && s.completedAt === null)) return e;
  }
  return null;
}

export function applyAction(w: Workout, action: WorkoutAction, ctx: ActionContext): Workout {
  if (w.finishedAt && action.type !== "setNotes") return w; // abgeschlossene Workouts sind hier unveränderlich
  const touch = (next: Workout): Workout => ({ ...next, updatedAt: ctx.now });
  const mapEx = (exerciseId: string, fn: (e: WorkoutExercise) => WorkoutExercise) =>
    touch({ ...w, exercises: w.exercises.map((e) => (e.id === exerciseId ? fn(e) : e)) });

  switch (action.type) {
    case "updateSet":
      return mapEx(action.exerciseId, (e) => ({ ...e, sets: rampWarmups(e, action.setId, updateSetWithCarry(e.sets, action.setId, sanitizePatch(action.patch))) }));

    case "completeSet":
    case "reopenSet":
    case "toggleSet": {
      const ex = w.exercises.find((e) => e.id === action.exerciseId);
      const set = ex?.sets.find((s) => s.id === action.setId);
      if (!ex || !set) return w;
      const completing = set.completedAt === null;
      if (action.type === "completeSet" && !completing) return w;
      if (action.type === "reopenSet" && completing) return w;
      // Ein Satz ohne Wiederholungen (bzw. ohne Dauer bei Halteübungen) kann nicht als erledigt gelten.
      if (completing && !isDoneWorkingSet({ ...set, type: "working", completedAt: ctx.now })) return w;
      // Ungültige Werte (z. B. aus älteren Ständen) dürfen nie als erledigter Satz in die Auswertung gelangen.
      if (completing && invalidSetFields(set).length > 0) return w;
      const next = mapEx(action.exerciseId, (e) => ({
        ...e,
        skipped: false,
        sets: e.sets.map((s) => (s.id === action.setId ? { ...s, completedAt: completing ? ctx.now : null } : s)),
      }));
      // Pause nach Arbeitssätzen; nicht nach Aufwärmsätzen und nicht direkt vor einem Drop-Satz (folgt ohne Pause).
      const following = ex.sets[ex.sets.findIndex((s) => s.id === set.id) + 1];
      if (completing && set.type !== "warmup" && following?.type !== "drop" && !w.editOf && !nextInSuperset(next, ex.id)) {
        return { ...next, restEndsAt: new Date(Date.parse(ctx.now) + restSecondsFor(ex, w.context?.exercisePrefs) * 1000).toISOString(), restPausedSeconds: null };
      }
      return next;
    }

    case "addSet":
      return mapEx(action.exerciseId, (e) => {
        const last = [...e.sets].reverse().find((s) => s.type !== "warmup") ?? e.sets.at(-1);
        return {
          ...e,
          sets: [
            ...e.sets,
            {
              id: ctx.id(),
              type: "working",
              weightKg: last?.weightKg ?? null,
              reps: last?.reps ?? null,
              rir: null,
              durationSeconds: last?.durationSeconds ?? null,
              completedAt: null,
            },
          ],
        };
      });

    case "removeSet":
      return mapEx(action.exerciseId, (e) => ({ ...e, sets: e.sets.filter((s) => s.id !== action.setId) }));

    case "skipExercise":
      return mapEx(action.exerciseId, (e) => ({ ...e, skipped: action.skipped }));

    case "replaceExercise":
      return mapEx(action.exerciseId, (e) => ({
        ...e,
        exerciseId: action.newExerciseId,
        previous: action.previous,
        recommendation: null, // Empfehlung galt für die alte Übung
        skipped: false,
        sets: e.sets.map((s) => ({
          ...s,
          weightKg: s.completedAt ? s.weightKg : (action.previous[0]?.weightKg ?? null),
          reps: s.completedAt ? s.reps : (action.previous[0]?.reps || null),
          durationSeconds: s.completedAt ? s.durationSeconds : (action.previous[0]?.durationSeconds ?? null),
        })),
      }));

    case "addExercise": {
      const ex = templateToExercise(
        { exerciseId: action.newExerciseId, plannedExerciseId: null, plan: null, warmupSets: 0, previous: action.previous, recommendation: null },
        ctx.id,
      );
      return touch({ ...w, exercises: [...w.exercises, ex] });
    }

    case "removeExercise":
      return touch({ ...w, exercises: normalizeSupersets(w.exercises.filter((e) => e.id !== action.exerciseId), ctx.id) });

    case "moveExercise": {
      const i = w.exercises.findIndex((e) => e.id === action.exerciseId);
      const j = i + action.direction;
      if (i < 0 || j < 0 || j >= w.exercises.length) return w;
      const list = [...w.exercises];
      [list[i], list[j]] = [list[j], list[i]];
      return touch({ ...w, exercises: normalizeSupersets(list, ctx.id) });
    }

    case "toggleSuperset": {
      const i = w.exercises.findIndex((e) => e.id === action.exerciseId);
      if (i < 0 || (!w.exercises[i].supersetGroup && i === w.exercises.length - 1)) return w;
      return touch({ ...w, exercises: toggleGroup(w.exercises, i, ctx.id) });
    }

    case "setExercisePref": {
      const prefs = { ...(w.context?.exercisePrefs ?? {}), [action.exerciseId]: action.pref };
      const context = { equipment: [], limitations: [], excludedExerciseIds: [], ...(w.context ?? {}), exercisePrefs: prefs };
      return { ...w, context };
    }

    case "setNotes":
      return touch({ ...w, notes: action.notes.slice(0, 2000) });

    case "setExerciseNotes":
      return mapEx(action.exerciseId, (e) => ({ ...e, notes: action.notes.slice(0, 1000) }));

    case "startRest":
      return { ...w, restEndsAt: new Date(Date.parse(ctx.now) + action.seconds * 1000).toISOString(), restPausedSeconds: null };

    case "adjustRest": {
      if (w.restPausedSeconds != null) return { ...w, restPausedSeconds: Math.max(0, w.restPausedSeconds + action.seconds) };
      if (!w.restEndsAt) return w;
      const end = Date.parse(w.restEndsAt) + action.seconds * 1000;
      return { ...w, restEndsAt: end <= Date.parse(ctx.now) ? null : new Date(end).toISOString() };
    }

    case "stopRest":
      return { ...w, restEndsAt: null, restPausedSeconds: null };

    case "pauseRest": {
      if (!w.restEndsAt) return w;
      const left = Math.round((Date.parse(w.restEndsAt) - Date.parse(ctx.now)) / 1000);
      return left > 0 ? { ...w, restEndsAt: null, restPausedSeconds: left } : w;
    }

    case "resumeRest":
      if (w.restPausedSeconds == null) return w;
      return { ...w, restEndsAt: new Date(Date.parse(ctx.now) + w.restPausedSeconds * 1000).toISOString(), restPausedSeconds: null };

    case "pauseWorkout": {
      if (w.pausedAt || w.editOf) return w;
      // Eine laufende Satzpause wird mit angehalten.
      const left = w.restEndsAt ? Math.round((Date.parse(w.restEndsAt) - Date.parse(ctx.now)) / 1000) : 0;
      return touch({ ...w, pausedAt: ctx.now, restEndsAt: null, restPausedSeconds: left > 0 ? left : (w.restPausedSeconds ?? null) });
    }

    case "resumeWorkout":
      if (!w.pausedAt) return w;
      return touch({ ...w, pausedSeconds: closePause(w, ctx.now), pausedAt: null });

    case "finish":
      return touch({
        ...w,
        finishedAt: w.editOf?.finishedAt ?? ctx.now,
        abortedByUser: Boolean(action.aborted),
        pausedSeconds: w.editOf ? (w.pausedSeconds ?? 0) : closePause(w, ctx.now),
        pausedAt: null,
        restEndsAt: null,
        restPausedSeconds: null,
      });
  }
}

/**
 * Satz ändern. Ändert der Nutzer das Gewicht eines offenen nummerierten Satzes, übernehmen die
 * folgenden offenen Sätze desselben Typs das neue Gewicht, sofern sie noch das alte (vorbelegte)
 * Gewicht tragen oder leer sind. Bewusst abweichend eingetragene Sätze bleiben unverändert;
 * erledigte Sätze werden nie verändert.
 */
/**
 * Aufwärmrampe nachziehen, wenn sich das Gewicht des ersten Arbeitssatzes ändert: Offene Aufwärmsätze,
 * die leer sind oder noch den alten Vorschlag tragen, bekommen die Rampe zum neuen Gewicht.
 * Selbst eingetragene oder erledigte Aufwärmsätze bleiben unverändert.
 */
function rampWarmups(ex: WorkoutExercise, setId: string, sets: WorkoutSet[]): WorkoutSet[] {
  const firstWork = ex.sets.find((s) => s.type !== "warmup");
  if (!firstWork || firstWork.id !== setId || firstWork.completedAt !== null || loadModeOf(ex.exerciseId) !== "load") return sets;
  const after = sets.find((s) => s.id === setId);
  if (!after || after.weightKg === firstWork.weightKg) return sets;
  const warmIdx = sets.flatMap((s, i) => (s.type === "warmup" ? [i] : []));
  if (!warmIdx.length) return sets;
  const oldRamp = warmupRamp(firstWork.weightKg, warmIdx.length);
  const newRamp = warmupRamp(after.weightKg, warmIdx.length);
  const out = [...sets];
  warmIdx.forEach((i, k) => {
    const s = out[i];
    if (s.completedAt !== null) return;
    const untouched = (s.weightKg === null && s.reps === null) || (s.weightKg === oldRamp[k].weightKg && s.reps === oldRamp[k].reps);
    if (untouched) out[i] = { ...s, weightKg: newRamp[k].weightKg, reps: newRamp[k].reps };
  });
  return out;
}

export function updateSetWithCarry(sets: WorkoutSet[], setId: string, patch: Partial<WorkoutSet>): WorkoutSet[] {
  const i = sets.findIndex((s) => s.id === setId);
  if (i < 0) return sets;
  const target = sets[i];
  const out = sets.map((s, j) => (j === i ? { ...s, ...patch } : s));
  if (!("weightKg" in patch) || target.completedAt !== null || !isNumberedSet(target.type)) return out;
  const oldW = target.weightKg;
  for (let j = i + 1; j < out.length; j++) {
    const s = out[j];
    if (s.completedAt !== null || s.type !== target.type) continue;
    if (s.weightKg === oldW || s.weightKg === null) out[j] = { ...s, weightKg: patch.weightKg ?? null };
  }
  return out;
}

const MAX_PAUSE_SECONDS = 86400;

/** Pausensumme einschließlich einer gerade laufenden Pause bis `now`. */
function closePause(w: Workout, now: string): number {
  const running = w.pausedAt ? Math.max(0, Math.round((Date.parse(now) - Date.parse(w.pausedAt)) / 1000)) : 0;
  return Math.min(MAX_PAUSE_SECONDS, (w.pausedSeconds ?? 0) + running);
}

/**
 * Aktive Trainingszeit in Sekunden: Ende (oder jetzt) − Beginn − Pausen.
 * Einzige Quelle für die angezeigte Dauer (Uhr im Training, Zusammenfassung, Verlauf).
 */
export function activeSeconds(t: { startedAt: string; finishedAt: string | null; pausedSeconds?: number | null; pausedAt?: string | null }, now?: string): number | null {
  const end = t.finishedAt ?? (t.pausedAt ? t.pausedAt : now) ?? null;
  if (!end) return null;
  return Math.max(0, Math.round((Date.parse(end) - Date.parse(t.startedAt)) / 1000) - (t.pausedSeconds ?? 0));
}

/** Aktive Dauer in Minuten (gerundet) oder null. */
export function activeMinutes(t: Parameters<typeof activeSeconds>[0], now?: string): number | null {
  const s = activeSeconds(t, now);
  return s === null ? null : Math.round(s / 60);
}

/**
 * Übernimmt nur gültige Satzwerte. Ungültige Werte (negativ, außerhalb des Bereichs, Bruchteile bei
 * Wiederholungen) werden zu „keine Angabe“ (null) – nie gerundet, begrenzt oder durch den alten Wert ersetzt.
 * Die Oberfläche meldet solche Eingaben bereits am Feld; dies ist die zweite Sicherung.
 */
function sanitizePatch(p: Partial<Pick<WorkoutSet, "weightKg" | "reps" | "rir" | "durationSeconds" | "type">>) {
  const out: typeof p = { ...p };
  const keep = (field: "weightKg" | "reps" | "rir" | "durationSeconds", v: number | null | undefined) =>
    v === null || v === undefined || !isValidSetValue(field, v) ? null : v;
  if ("weightKg" in p) out.weightKg = keep("weightKg", p.weightKg);
  if ("reps" in p) out.reps = keep("reps", p.reps);
  if ("durationSeconds" in p) out.durationSeconds = keep("durationSeconds", p.durationSeconds);
  if ("rir" in p) out.rir = keep("rir", p.rir);
  return out;
}

// ───────────────────────── Auswertung ─────────────────────────

/** Erledigte Arbeitssätze (Aufwärmsätze zählen nie). */
export function completedWorkingSets(ex: WorkoutExercise): WorkoutSet[] {
  return ex.sets.filter(isDoneWorkingSet);
}

/**
 * Status über die zentrale Statuslogik. `planned` kommt aus dem Plan
 * (alle geplanten Übungen des Tages), nicht aus dem aktuellen Workout,
 * damit entfernte Übungen den Erfüllungsgrad korrekt senken.
 */
export function workoutStatus(w: Workout, planned: { plannedExerciseId: string; sets: number }[]): WorkoutStatusResult {
  return deriveWorkoutStatus({
    isSpontaneous: w.isSpontaneous,
    startedAt: w.startedAt,
    finishedAt: w.finishedAt,
    abortedByUser: w.abortedByUser,
    planned: w.isSpontaneous ? [] : planned,
    performed: w.exercises.map((e) => ({ plannedExerciseId: e.plannedExerciseId, completedSets: completedWorkingSets(e).length })),
  });
}

/** Geplante Sätze laut Vorlage des Workouts (für lokale Statusanzeige ohne Server). */
export function plannedFromWorkout(w: Workout): { plannedExerciseId: string; sets: number }[] {
  return w.exercises
    .filter((e) => e.plannedExerciseId && e.plan)
    .map((e) => ({ plannedExerciseId: e.plannedExerciseId as string, sets: (e.plan as ExercisePlan).sets }));
}

export interface WorkoutTotals {
  workingSets: number;
  /** Summe Gewicht × Wiederholungen der erledigten Arbeitssätze (nur Sätze mit Zusatzlast, ohne Unterstützung). */
  volumeKg: number;
  reps: number;
  durationMinutes: number | null;
}

export function workoutTotals(w: Workout, now?: string): WorkoutTotals {
  let workingSets = 0;
  let volumeKg = 0;
  let reps = 0;
  for (const e of w.exercises) {
    const countsLoad = loadModeOf(e.exerciseId) === "load";
    for (const s of completedWorkingSets(e)) {
      workingSets++;
      reps += s.reps ?? 0;
      if (countsLoad && s.weightKg) volumeKg += s.weightKg * (s.reps ?? 0);
    }
  }
  const durationMinutes = activeMinutes(w, now);
  return { workingSets, volumeKg: Math.round(volumeKg), reps, durationMinutes };
}

/** Offene (nicht erledigte) Arbeitssätze nicht übersprungener Übungen. */
export function openWorkingSets(w: Workout): number {
  return w.exercises
    .filter((e) => !e.skipped)
    .reduce((n, e) => n + e.sets.filter((s) => s.type !== "warmup" && s.completedAt === null).length, 0);
}

/** Zahleneingabe mit deutschem Komma. Leere Eingabe → null, ungültig → undefined. */
export function parseDecimal(input: string): number | null | undefined {
  const t = input.trim().replace(",", ".");
  if (t === "") return null;
  if (!/^\d+(\.\d+)?$/.test(t)) return undefined;
  return Number(t);
}

// ───────────────────────── Korrektur gespeicherter Trainings ─────────────────────────

export interface StoredSession {
  id: string;
  name: string;
  planVersionId: string | null;
  trainingDayId: string | null;
  isSpontaneous: boolean;
  scheduledDate: string | null;
  startedAt: string;
  finishedAt: string;
  abortedByUser: boolean;
  notes: string | null;
  pausedSeconds?: number;
  pausedAt?: string | null;
  exercises: {
    id: string;
    exerciseId: string;
    plannedExerciseId: string | null;
    plan: ExercisePlan | null;
    skipped: boolean;
    notes: string | null;
    supersetGroup?: string | null;
    sets: { id: string; type: SetType; weightKg: number | null; reps: number | null; rir: number | null; durationSeconds?: number | null; completedAt: string | null }[];
  }[];
}

/**
 * Übernimmt ein noch laufendes Training vom Server (z. B. auf einem anderen Gerät begonnen).
 * Gleiche IDs, damit der Server weiter denselben Datensatz aktualisiert. `updatedAt` ist der
 * Serverstand, damit Konflikte erkannt werden. Vorwerte und Empfehlungen kommen frisch vom Server.
 */
export function workoutForResume(
  s: Omit<StoredSession, "finishedAt">,
  opts: { updatedAt: string; previous: Map<string, WorkoutExercise["previous"]>; recommendations: Map<string, Recommendation>; context?: WorkoutContext | null },
): Workout {
  return {
    context: opts.context ?? null,
    id: s.id,
    name: s.name,
    planVersionId: s.planVersionId,
    trainingDayId: s.trainingDayId,
    isSpontaneous: s.isSpontaneous,
    scheduledDate: s.scheduledDate,
    startedAt: s.startedAt,
    finishedAt: null,
    abortedByUser: false,
    notes: s.notes ?? "",
    pausedSeconds: s.pausedSeconds ?? 0,
    pausedAt: s.pausedAt ?? null,
    updatedAt: opts.updatedAt,
    restEndsAt: null,
    exercises: s.exercises.map((e) => ({
      id: e.id,
      exerciseId: e.exerciseId,
      plannedExerciseId: e.plannedExerciseId,
      plan: e.plan,
      previous: opts.previous.get(e.exerciseId) ?? [],
      recommendation: e.plannedExerciseId ? (opts.recommendations.get(e.exerciseId) ?? null) : null,
      skipped: e.skipped,
      notes: e.notes ?? "",
      supersetGroup: e.supersetGroup ?? null,
      sets: e.sets.map((x) => ({ ...x })),
    })),
  };
}

/** Lädt ein gespeichertes Training zur Korrektur (gleiche IDs → der Server aktualisiert statt zu duplizieren). */
export function workoutForEdit(s: StoredSession, now: string): Workout {
  return {
    id: s.id,
    name: s.name,
    planVersionId: s.planVersionId,
    trainingDayId: s.trainingDayId,
    isSpontaneous: s.isSpontaneous,
    scheduledDate: s.scheduledDate,
    startedAt: s.startedAt,
    finishedAt: null,
    abortedByUser: s.abortedByUser,
    notes: s.notes ?? "",
    pausedSeconds: s.pausedSeconds ?? 0,
    pausedAt: null,
    updatedAt: now,
    restEndsAt: null,
    editOf: { finishedAt: s.finishedAt },
    exercises: s.exercises.map((e) => ({
      id: e.id,
      exerciseId: e.exerciseId,
      plannedExerciseId: e.plannedExerciseId,
      plan: e.plan,
      previous: [],
      recommendation: null,
      skipped: e.skipped,
      notes: e.notes ?? "",
      supersetGroup: e.supersetGroup ?? null,
      sets: e.sets.map((x) => ({ ...x })),
    })),
  };
}

/** Nächster Satztyp beim Antippen der Satznummer: Arbeitssatz → Aufwärmsatz → Drop-Satz → Arbeitssatz. */
export function nextSetType(t: SetType): SetType {
  return t === "working" ? "warmup" : t === "warmup" ? "drop" : "working";
}

/**
 * Plausibilitätsprüfung einer Gewichtseingabe gegenüber der letzten Einheit (Tippfehler wie 800 statt 80).
 * Liefert einen Hinweistext oder null. Blockiert nichts.
 */
export function implausibleWeight(weightKg: number | null, previous: PreviousSet[]): string | null {
  if (!weightKg) return null;
  const ref = Math.max(0, ...previous.filter((p) => !p.type || isNumberedSet(p.type)).map((p) => p.weightKg ?? 0));
  if (ref <= 0) return null;
  if (weightKg >= ref * 1.5 && weightKg - ref >= 10) return `Deutlich mehr als letztes Mal (${String(ref).replace(".", ",")} kg). Tippfehler?`;
  return null;
}

/** RIR (gespeichert) ↔ RPE (Anzeige): RPE = 10 − RIR. */
export function rirToRpe(rir: number | null): number | null {
  return rir === null ? null : Math.max(0, 10 - rir);
}
export function rpeToRir(rpe: number | null): number | null {
  // Ungültige RPE-Werte werden nicht in den gültigen Bereich gezogen, sondern bleiben ungültig.
  return rpe === null ? null : 10 - rpe;
}

/**
 * Der aktuelle Satz: in der ersten nicht übersprungenen Übung mit offenen Sätzen der erste offene
 * Satz nach dem zuletzt abgehakten (ausgelassene Aufwärmsätze halten den Fokus nicht fest – auch nicht,
 * wenn alle Arbeitssätze der Übung erledigt sind).
 */
export function currentSet(w: Workout): { exId: string; setId: string } | null {
  for (const ex of w.exercises) {
    if (ex.skipped) continue;
    const open = ex.sets.filter((x) => x.completedAt === null);
    if (!open.length) continue;
    // Nur noch ausgelassene Aufwärmsätze offen: Die Übung ist erledigt, der Fokus geht zur nächsten.
    if (ex.sets.some((x) => x.type !== "warmup") && open.every((x) => x.type === "warmup")) continue;
    const lastDone = ex.sets.findLastIndex((x) => x.completedAt !== null);
    const s = ex.sets.slice(lastDone + 1).find((x) => x.completedAt === null) ?? open[0];
    return { exId: ex.id, setId: s.id };
  }
  return null;
}
