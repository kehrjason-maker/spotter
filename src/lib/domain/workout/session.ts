/**
 * Laufendes Workout als reines Datenmodell (offline-fähig, clientseitig gespeichert).
 *
 * Alle Änderungen sind reine Funktionen: (Workout, Aktion) → neues Workout.
 * IDs werden clientseitig erzeugt, damit die Synchronisation idempotent ist.
 * Status und Erfüllungsgrad kommen ausschließlich aus `deriveWorkoutStatus`.
 */
import type { TrainingContext } from "../exercises/alternatives";
import { loadModeOf } from "../exercises/catalog";
import { deriveWorkoutStatus, type WorkoutStatusResult } from "./status";
import { isDoneWorkingSet } from "./sets";

export type SetType = "warmup" | "working" | "drop";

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
  const prev = ex.previous[index] ?? ex.previous.at(-1);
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

function templateToExercise(ex: TemplateExercise, id: IdFn): WorkoutExercise {
  const workingCount = ex.plan?.sets ?? Math.max(1, ex.previous.length || 3);
  const warmups: WorkoutSet[] = Array.from({ length: ex.warmupSets }, () => ({
    id: id(),
    type: "warmup",
    weightKg: null,
    reps: null,
    rir: null,
    completedAt: null,
  }));
  const working: WorkoutSet[] = Array.from({ length: workingCount }, (_, i) => ({
    id: id(),
    type: "working",
    ...prefill(ex, i),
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
  const out = list.map((e) => ({ ...e, supersetGroup: e.supersetGroup ?? null }));
  const seen = new Set<string>();
  let i = 0;
  while (i < out.length) {
    const g = out[i].supersetGroup;
    if (!g) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < out.length && out[j + 1].supersetGroup === g) j++;
    if (j === i) out[i].supersetGroup = null;
    else if (seen.has(g)) {
      const fresh = id();
      for (let k = i; k <= j; k++) out[k].supersetGroup = fresh;
    }
    seen.add(g);
    i = j + 1;
  }
  return out;
}

/** Anzeige „A1“, „A2“, „B1“ … für Übungen in Supersätzen (Reihenfolge im Training). */
export function supersetLabels(w: Pick<Workout, "exercises">): Map<string, string> {
  const labels = new Map<string, string>();
  const letters = new Map<string, string>();
  const counts = new Map<string, number>();
  for (const e of w.exercises) {
    const g = e.supersetGroup;
    if (!g) continue;
    if (!letters.has(g)) letters.set(g, String.fromCharCode(65 + (letters.size % 26)));
    const n = (counts.get(g) ?? 0) + 1;
    counts.set(g, n);
    labels.set(e.id, `${letters.get(g)}${n}`);
  }
  return labels;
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
      return mapEx(action.exerciseId, (e) => ({
        ...e,
        sets: e.sets.map((s) => (s.id === action.setId ? { ...s, ...sanitizePatch(action.patch) } : s)),
      }));

    case "toggleSet": {
      const ex = w.exercises.find((e) => e.id === action.exerciseId);
      const set = ex?.sets.find((s) => s.id === action.setId);
      if (!ex || !set) return w;
      const completing = set.completedAt === null;
      // Ein Satz ohne Wiederholungen (bzw. ohne Dauer bei Halteübungen) kann nicht als erledigt gelten.
      if (completing && !isDoneWorkingSet({ ...set, type: "working", completedAt: ctx.now })) return w;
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
      if (i < 0) return w;
      const list = w.exercises.map((e) => ({ ...e }));
      if (list[i].supersetGroup) {
        // Aus dem Supersatz lösen; ein Rest aus einer Übung verliert die Gruppe automatisch.
        const g = list[i].supersetGroup;
        list[i].supersetGroup = null;
        // Übungen danach bilden ggf. eine eigene Gruppe.
        const fresh = ctx.id();
        for (let k = i + 1; k < list.length && list[k].supersetGroup === g; k++) list[k].supersetGroup = fresh;
      } else {
        const nextEx = list[i + 1];
        if (!nextEx) return w;
        // Mit der nächsten Übung verbinden (bzw. deren Supersatz beitreten).
        const g = nextEx.supersetGroup ?? ctx.id();
        list[i].supersetGroup = g;
        nextEx.supersetGroup = g;
      }
      return touch({ ...w, exercises: normalizeSupersets(list, ctx.id) });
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

function sanitizePatch(p: Partial<Pick<WorkoutSet, "weightKg" | "reps" | "rir" | "durationSeconds" | "type">>) {
  const out: typeof p = { ...p };
  if ("weightKg" in p) out.weightKg = p.weightKg === null || p.weightKg === undefined ? null : clamp(round2(p.weightKg), 0, 1000);
  if ("reps" in p) out.reps = p.reps === null || p.reps === undefined ? null : clamp(Math.round(p.reps), 0, 200);
  if ("durationSeconds" in p)
    out.durationSeconds = p.durationSeconds === null || p.durationSeconds === undefined ? null : clamp(Math.round(p.durationSeconds), 0, 3600);
  if ("rir" in p) out.rir = p.rir === null || p.rir === undefined ? null : clamp(Math.round(p.rir * 2) / 2, 0, 10);
  return out;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round2 = (v: number) => Math.round(v * 100) / 100;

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

/** RIR (gespeichert) ↔ RPE (Anzeige): RPE = 10 − RIR. */
export function rirToRpe(rir: number | null): number | null {
  return rir === null ? null : Math.max(0, 10 - rir);
}
export function rpeToRir(rpe: number | null): number | null {
  return rpe === null ? null : Math.min(10, Math.max(0, 10 - rpe));
}
