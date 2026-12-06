"use client";

/**
 * Lokaler Workout-Speicher mit Sync-Warteschlange.
 *
 * - Das laufende Workout liegt in localStorage und übersteht Reload, Funkloch und Flugmodus.
 * - Jede Änderung wird lokal gespeichert und verzögert an den Server übertragen.
 * - Beendete Workouts warten in der Warteschlange, bis der Server sie bestätigt hat.
 * - Der Server-Stand ist idempotent: dasselbe Workout mehrfach zu senden ist unschädlich.
 */
import { applyAction, createWorkout, type Workout, type WorkoutAction, type WorkoutTemplate } from "@/lib/domain/workout/session";
import { saveEditedWorkout, syncWorkout } from "@/server/workout-actions";

const ACTIVE_KEY = "spotter-active-workout-v1";
const OUTBOX_KEY = "spotter-workout-outbox-v1";
const SYNCED_KEY = "spotter-workout-synced-v1";
const SYNC_DELAY_MS = 1500;

export type SyncState = "idle" | "pending" | "syncing" | "offline" | "error" | "auth";

interface Snapshot {
  active: Workout | null;
  outbox: Workout[];
  sync: SyncState;
  /** Zuletzt serverseitig ausgewertete Workout-IDs (für die Weiterleitung zur Zusammenfassung). */
  finalized: string[];
}

let state: Snapshot = { active: null, outbox: [], sync: "idle", finalized: [] };
let loaded = false;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;
let inFlight: Promise<void> | null = null;

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Speicher voll/gesperrt: Zustand bleibt im Speicher, Sync läuft weiter */
  }
}

function ensureLoaded() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  state = { ...state, active: read<Workout | null>(ACTIVE_KEY, null), outbox: read<Workout[]>(OUTBOX_KEY, []) };
  window.addEventListener("online", () => void syncNow());
  window.addEventListener("storage", (e) => {
    if (e.key === ACTIVE_KEY || e.key === OUTBOX_KEY) {
      state = { ...state, active: read(ACTIVE_KEY, null), outbox: read(OUTBOX_KEY, []) };
      emit();
    }
  });
}

function emit() {
  for (const l of listeners) l();
}

function setState(patch: Partial<Snapshot>) {
  state = { ...state, ...patch };
  if ("active" in patch) write(ACTIVE_KEY, state.active);
  if ("outbox" in patch) write(OUTBOX_KEY, state.outbox.length ? state.outbox : null);
  emit();
}

export function subscribe(listener: () => void) {
  ensureLoaded();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSnapshot(): Snapshot {
  ensureLoaded();
  return state;
}

const SERVER_SNAPSHOT: Snapshot = { active: null, outbox: [], sync: "idle", finalized: [] };
export function getServerSnapshot(): Snapshot {
  return SERVER_SNAPSHOT;
}

const newId = () => crypto.randomUUID();

export function startWorkout(template: WorkoutTemplate, opts: { spontaneous?: boolean } = {}): Workout {
  ensureLoaded();
  const w = createWorkout(template, { id: newId, now: new Date().toISOString(), spontaneous: opts.spontaneous });
  setState({ active: w, sync: "pending" });
  void syncNow();
  return w;
}

export function dispatch(action: WorkoutAction) {
  ensureLoaded();
  if (!state.active) return;
  const next = applyAction(state.active, action, { id: newId, now: new Date().toISOString() });
  if (next === state.active) return;
  const changedData = next.updatedAt !== state.active.updatedAt;
  setState({ active: next, ...(changedData ? { sync: "pending" as SyncState } : {}) });
  if (changedData) scheduleSync();
}

/** Beendet das laufende Workout und reiht es zur Übertragung ein. */
export async function finishWorkout(opts: { aborted?: boolean } = {}): Promise<{ id: string; finalized: boolean }> {
  ensureLoaded();
  const w = state.active;
  if (!w) throw new Error("Kein laufendes Training");
  const done = applyAction(w, { type: "finish", aborted: opts.aborted }, { id: newId, now: new Date().toISOString() });
  setState({ active: null, outbox: [...state.outbox.filter((o) => o.id !== done.id), done], sync: "pending" });
  await syncNow();
  return { id: done.id, finalized: state.finalized.includes(done.id) };
}

/** Lädt ein gespeichertes Training zur Korrektur. Nur möglich, wenn kein Training läuft. */
export function startEdit(w: Workout): boolean {
  ensureLoaded();
  if (state.active) return false;
  setState({ active: w });
  return true;
}

/** Speichert eine Korrektur (nur online; wird nicht über die Warteschlange gesendet). */
export async function saveEdit(): Promise<{ ok: true; id: string } | { ok: false; message: string }> {
  ensureLoaded();
  const w = state.active;
  if (!w?.editOf) return { ok: false, message: "Keine Korrektur aktiv." };
  const done = applyAction(w, { type: "finish", aborted: w.abortedByUser }, { id: newId, now: new Date().toISOString() });
  let res;
  try {
    res = await saveEditedWorkout(toSnapshot(done));
  } catch {
    return { ok: false, message: "Keine Verbindung. Korrekturen können nur online gespeichert werden." };
  }
  if (!res.ok) return res;
  setState({ active: null });
  return { ok: true, id: w.id };
}

/** Entfernt ein Workout lokal (nach serverseitigem Verwerfen). */
export function dropLocal(id: string) {
  ensureLoaded();
  setState({
    active: state.active?.id === id ? null : state.active,
    outbox: state.outbox.filter((o) => o.id !== id),
  });
}

/** Löscht alle lokalen Trainingsdaten (Abmeldung, Kontolöschung). */
export function clearLocalWorkoutData() {
  for (const k of [ACTIVE_KEY, OUTBOX_KEY, SYNCED_KEY]) write(k, null);
  state = { active: null, outbox: [], sync: "idle", finalized: [] };
  emit();
}

function scheduleSync() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), SYNC_DELAY_MS);
}

function toSnapshot(w: Workout) {
  return {
    id: w.id,
    name: w.name,
    planVersionId: w.planVersionId,
    trainingDayId: w.trainingDayId,
    isSpontaneous: w.isSpontaneous,
    scheduledDate: w.scheduledDate,
    startedAt: w.startedAt,
    finishedAt: w.finishedAt,
    abortedByUser: w.abortedByUser,
    notes: w.notes,
    updatedAt: w.updatedAt,
    exercises: w.exercises.map((e) => ({
      id: e.id,
      exerciseId: e.exerciseId,
      plannedExerciseId: e.plannedExerciseId,
      plan: e.plan,
      skipped: e.skipped,
      notes: e.notes,
      sets: e.sets.map((s) => ({ id: s.id, type: s.type, weightKg: s.weightKg, reps: s.reps, rir: s.rir, completedAt: s.completedAt })),
    })),
  };
}

/** Überträgt alles Ausstehende. Mehrfache Aufrufe werden zusammengefasst. */
export function syncNow(): Promise<void> {
  ensureLoaded();
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (inFlight) return inFlight.then(() => syncNow());
  inFlight = run().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function run() {
  const synced = read<Record<string, string>>(SYNCED_KEY, {});
  // Korrekturen gespeicherter Trainings laufen nicht über die Warteschlange (explizites Speichern).
  const active = state.active && !state.active.editOf ? state.active : null;
  const queue = [...state.outbox, ...(active ? [active] : [])].filter((w) => synced[w.id] !== w.updatedAt || w.finishedAt);
  if (!queue.length) {
    setState({ sync: "idle" });
    return;
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    setState({ sync: "offline" });
    return;
  }
  setState({ sync: "syncing" });
  let failure: SyncState | null = null;
  for (const w of queue) {
    let res;
    try {
      res = await syncWorkout(toSnapshot(w));
    } catch {
      failure = "offline";
      break;
    }
    if (!res.ok) {
      failure = res.reason === "auth" ? "auth" : "error";
      if (res.reason === "invalid") console.error("Workout ungültig", res.message);
      continue;
    }
    synced[w.id] = w.updatedAt;
    if (w.finishedAt && (res.finalized || res.result !== "ok")) {
      // Server hat das Workout übernommen und ausgewertet (oder kennt bereits einen neueren Stand).
      delete synced[w.id];
      setState({ outbox: state.outbox.filter((o) => o.id !== w.id), finalized: [...state.finalized, w.id] });
    }
  }
  write(SYNCED_KEY, synced);
  // Während der Übertragung neu entstandene Änderungen erneut einplanen.
  const stillDirty = state.active && !state.active.editOf && synced[state.active.id] !== state.active.updatedAt;
  setState({ sync: failure ?? (stillDirty || state.outbox.length ? "pending" : "idle") });
  if (stillDirty && !failure) scheduleSync();
}
