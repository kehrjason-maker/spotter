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
import { reportClientError } from "@/lib/telemetry/client";

const ACTIVE_KEY = "spotter-active-workout-v1";
const OUTBOX_KEY = "spotter-workout-outbox-v1";
const SYNCED_KEY = "spotter-workout-synced-v1";
/** Zuletzt gesendeter Stand je Workout (auch wenn die Bestätigung verloren ging, z. B. Seite geschlossen). */
const SENT_KEY = "spotter-workout-sent-v1";
/** Konto, dem die lokalen Trainingsdaten auf diesem Gerät gerade zugeordnet sind. */
const OWNER_KEY = "spotter-workout-owner-v1";
const SYNC_DELAY_MS = 1500;
/** Wartezeiten für automatische Wiederholungen nach fehlgeschlagener Übertragung (danach alle 2 min). */
const RETRY_DELAYS_MS = [5_000, 15_000, 30_000, 60_000, 120_000];

export type SyncState = "idle" | "pending" | "syncing" | "offline" | "error" | "auth" | "wrong_user";

/**
 * Konflikt mit einem anderen Gerät:
 * - "newer_remote": auf dem Server liegt ein neuerer Stand dieses Trainings.
 * - "finished_remote": das Training wurde anderswo beendet und ausgewertet.
 */
export type WorkoutConflict = { kind: "newer_remote"; workoutId: string } | { kind: "finished_remote"; name: string };

interface Snapshot {
  active: Workout | null;
  outbox: Workout[];
  sync: SyncState;
  /** Zuletzt serverseitig ausgewertete Workout-IDs (für die Weiterleitung zur Zusammenfassung). */
  finalized: string[];
  conflict: WorkoutConflict | null;
}

const EMPTY: Snapshot = { active: null, outbox: [], sync: "idle", finalized: [], conflict: null };
let state: Snapshot = EMPTY;
let owner: string | null = null;
let loaded = false;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;
let inFlight: Promise<void> | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let retryAttempt = 0;

/** Lokale Schlüssel sind je Konto getrennt; ohne bekanntes Konto gelten die alten, kontolosen Schlüssel. */
const scoped = (key: string, uid: string | null = owner) => (uid ? `${key}:${uid}` : key);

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

function loadScope() {
  state = { ...EMPTY, active: read<Workout | null>(scoped(ACTIVE_KEY), null), outbox: read<Workout[]>(scoped(OUTBOX_KEY), []) };
}

function ensureLoaded() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  owner = read<string | null>(OWNER_KEY, null);
  loadScope();
  window.addEventListener("online", () => void syncNow());
  // Nach Bildschirmsperre oder App-Wechsel sofort nachholen, was noch aussteht.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void syncNow();
  });
  window.addEventListener("storage", (e) => {
    if (e.key === OWNER_KEY) {
      owner = read<string | null>(OWNER_KEY, null);
      loadScope();
      emit();
    } else if (e.key === scoped(ACTIVE_KEY) || e.key === scoped(OUTBOX_KEY)) {
      state = { ...state, active: read(scoped(ACTIVE_KEY), null), outbox: read(scoped(OUTBOX_KEY), []) };
      emit();
    }
  });
}

/**
 * Ordnet die lokalen Trainingsdaten dem angemeldeten Konto zu. Meldet sich auf diesem Gerät
 * ein anderes Konto an, werden dessen eigene Daten geladen; die Daten des vorherigen Kontos
 * bleiben getrennt liegen und werden nie unter dem neuen Konto gespeichert.
 */
export function bindUser(uid: string) {
  ensureLoaded();
  if (uid === owner) return;
  if (owner === null) {
    // Daten aus der Zeit vor der Kontobindung übernimmt das erste angemeldete Konto.
    const legacyActive = read<Workout | null>(ACTIVE_KEY, null);
    const legacyOutbox = read<Workout[]>(OUTBOX_KEY, []);
    if ((legacyActive || legacyOutbox.length) && !read(scoped(ACTIVE_KEY, uid), null) && !read<Workout[]>(scoped(OUTBOX_KEY, uid), []).length) {
      write(scoped(ACTIVE_KEY, uid), legacyActive);
      write(scoped(OUTBOX_KEY, uid), legacyOutbox.length ? legacyOutbox : null);
      write(scoped(SYNCED_KEY, uid), read(SYNCED_KEY, null));
      for (const k of [ACTIVE_KEY, OUTBOX_KEY, SYNCED_KEY]) write(k, null);
    }
  }
  owner = uid;
  write(OWNER_KEY, uid);
  loadScope();
  emit();
  void syncNow();
}

export function currentOwner(): string | null {
  ensureLoaded();
  return owner;
}

function emit() {
  for (const l of listeners) l();
}

function setState(patch: Partial<Snapshot>) {
  state = { ...state, ...patch };
  if ("active" in patch) write(scoped(ACTIVE_KEY), state.active);
  if ("outbox" in patch) write(scoped(OUTBOX_KEY), state.outbox.length ? state.outbox : null);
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

export function getServerSnapshot(): Snapshot {
  return EMPTY;
}

const newId = () => crypto.randomUUID();

/**
 * Zeitstempel für Änderungen: nie älter als der bekannte Stand des Trainings, damit eine
 * nachgehende Geräteuhr eine auf einem anderen Gerät fortgesetzte Einheit nicht als „älter" markiert.
 */
function stamp(w: Workout | null): string {
  const now = Date.now();
  const floor = w ? Date.parse(w.updatedAt) + 1 : 0;
  return new Date(Math.max(now, floor)).toISOString();
}

export function startWorkout(template: WorkoutTemplate, opts: { spontaneous?: boolean } = {}): Workout {
  ensureLoaded();
  const w = createWorkout(template, { id: newId, now: new Date().toISOString(), spontaneous: opts.spontaneous });
  setState({ active: w, sync: "pending", conflict: null });
  void syncNow();
  return w;
}

export function dispatch(action: WorkoutAction) {
  ensureLoaded();
  if (!state.active) return;
  const next = applyAction(state.active, action, { id: newId, now: stamp(state.active) });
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
  const done = applyAction(w, { type: "finish", aborted: opts.aborted }, { id: newId, now: stamp(w) });
  setState({ active: null, conflict: null, outbox: [...state.outbox.filter((o) => o.id !== done.id), done], sync: "pending" });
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

/**
 * Setzt ein auf dem Server begonnenes Training auf diesem Gerät fort (anderes Gerät,
 * gelöschter Browserspeicher). Nur möglich, wenn hier kein anderes Training läuft.
 */
export function resumeWorkout(w: Workout): boolean {
  ensureLoaded();
  if (state.active && state.active.id !== w.id) return false;
  markSynced(w.id, w.updatedAt);
  setState({ active: w, conflict: null, sync: "idle" });
  return true;
}

/** Merkt sich den zuletzt bestätigten Serverstand (Grundlage der Konflikterkennung). */
function markSynced(id: string, updatedAt: string | null) {
  for (const key of [SYNCED_KEY, SENT_KEY]) {
    const map = read<Record<string, string>>(scoped(key), {});
    if (updatedAt && key === SYNCED_KEY) map[id] = updatedAt;
    else delete map[id];
    write(scoped(key), map);
  }
}

/** Konflikt lösen: den neueren Stand vom anderen Gerät übernehmen. */
export function acceptRemote(w: Workout) {
  ensureLoaded();
  if (state.active?.id !== w.id) return;
  markSynced(w.id, w.updatedAt);
  setState({ active: w, conflict: null, sync: "idle" });
}

/** Konflikt lösen: den Stand dieses Geräts behalten (überschreibt den anderen Stand). */
export function keepLocal() {
  ensureLoaded();
  const w = state.active;
  if (!w) return;
  // Ohne bekannten Basisstand und mit neuem Zeitstempel überschreibt dieser Stand den anderen.
  markSynced(w.id, null);
  setState({ active: { ...w, updatedAt: new Date(Math.max(Date.now(), Date.parse(w.updatedAt) + 1)).toISOString() }, conflict: null, sync: "pending" });
  void syncNow();
}

export function dismissConflict() {
  ensureLoaded();
  setState({ conflict: null });
}

/** Speichert eine Korrektur (nur online; wird nicht über die Warteschlange gesendet). */
export async function saveEdit(): Promise<{ ok: true; id: string } | { ok: false; message: string }> {
  ensureLoaded();
  const w = state.active;
  if (!w?.editOf) return { ok: false, message: "Keine Korrektur aktiv." };
  const done = applyAction(w, { type: "finish", aborted: w.abortedByUser }, { id: newId, now: stamp(w) });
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

/** Löscht die lokalen Trainingsdaten des aktuellen Kontos (Abmeldung, Kontolöschung). */
export function clearLocalWorkoutData() {
  ensureLoaded();
  for (const k of [ACTIVE_KEY, OUTBOX_KEY, SYNCED_KEY, SENT_KEY]) {
    write(scoped(k), null);
    write(k, null);
  }
  write(OWNER_KEY, null);
  // Entwürfe (Onboarding, Plan-Builder) enthalten persönliche Angaben: beim Abmelden ebenfalls entfernen.
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith("spotter-onboarding-draft-v1") || k.startsWith("spotter-plan-draft-v1")) localStorage.removeItem(k);
  } catch {
    /* ignorieren */
  }
  owner = null;
  state = EMPTY;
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
    pausedSeconds: w.pausedSeconds ?? 0,
    pausedAt: w.pausedAt ?? null,
    updatedAt: w.updatedAt,
    exercises: w.exercises.map((e) => ({
      id: e.id,
      exerciseId: e.exerciseId,
      plannedExerciseId: e.plannedExerciseId,
      plan: e.plan,
      skipped: e.skipped,
      supersetGroup: e.supersetGroup ?? null,
      notes: e.notes,
      sets: e.sets.map((s) => ({ id: s.id, type: s.type, weightKg: s.weightKg, reps: s.reps, rir: s.rir, durationSeconds: s.durationSeconds ?? null, completedAt: s.completedAt })),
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

function latestOf(a?: string, b?: string): string | null {
  if (!a) return b ?? null;
  if (!b) return a;
  return Date.parse(a) >= Date.parse(b) ? a : b;
}

async function run() {
  const scope = owner;
  const synced = read<Record<string, string>>(scoped(SYNCED_KEY, scope), {});
  // Korrekturen gespeicherter Trainings laufen nicht über die Warteschlange (explizites Speichern),
  // ein ungelöster Konflikt wartet auf die Entscheidung des Nutzers.
  const active = state.active && !state.active.editOf && state.conflict?.kind !== "newer_remote" ? state.active : null;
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
  // Nur geänderte Einträge zurückschreiben (parallel gesetzte Basisstände nicht überschreiben).
  const touched = new Map<string, string | null>();
  for (const w of queue) {
    let res;
    try {
      // Basis für die Konflikterkennung: der neueste eigene Stand, den der Server haben kann.
      const sent = read<Record<string, string>>(scoped(SENT_KEY, scope), {});
      const base = latestOf(synced[w.id], sent[w.id]);
      sent[w.id] = w.updatedAt;
      write(scoped(SENT_KEY, scope), sent);
      const t0 = Date.now();
      res = await syncWorkout(toSnapshot(w), scope, base);
      if (Date.now() - t0 > 5000) reportClientError("workout_sync_slow", `sync ${Math.round((Date.now() - t0) / 1000)} s${w.finishedAt ? " (Abschluss)" : ""}`);
    } catch {
      // Nur wirklich ohne Netz „offline“ melden; sonst (Zeitüberschreitung, Serverfehler, neue App-Version)
      // ist es ein Übertragungsfehler, der automatisch wiederholt wird.
      failure = typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "error";
      break;
    }
    // Während der Übertragung hat sich das Konto geändert: Ergebnis gehört nicht zu diesem Stand.
    if (scope !== owner) return;
    if (!res.ok) {
      failure = res.reason === "auth" || res.reason === "wrong_user" ? res.reason : "error";
      if (res.reason === "invalid") console.error("Workout ungültig", res.message);
      if (failure === "error") reportClientError("workout_sync_failed", `${res.reason}${"message" in res && res.message ? `: ${res.message}` : ""}${w.finishedAt ? " (Abschluss)" : ""}`);
      if (failure !== "error") break;
      continue;
    }
    if (res.result === "conflict" || (res.result === "stale" && !w.finishedAt)) {
      reportClientError("workout_sync_conflict", `${res.result}${w.finishedAt ? " (Abschluss)" : ""}`);
      if (state.active?.id === w.id) {
        setState({ conflict: { kind: "newer_remote", workoutId: w.id } });
      } else if (w.finishedAt && !state.active) {
        // Beendet auf Basis eines veralteten Stands: zurück in den Trainingsmodus, Nutzer entscheidet.
        setState({
          outbox: state.outbox.filter((o) => o.id !== w.id),
          active: { ...w, finishedAt: null, abortedByUser: false },
          conflict: { kind: "newer_remote", workoutId: w.id },
        });
      } else failure = "error";
      continue;
    }
    if (!w.finishedAt && res.result === "finalized" && state.active?.id === w.id) {
      // Anderswo beendet und ausgewertet: hier nicht weiterführen.
      touched.set(w.id, null);
      setState({ active: null, conflict: { kind: "finished_remote", name: w.name } });
      continue;
    }
    touched.set(w.id, w.updatedAt);
    if (w.finishedAt && (res.finalized || res.result !== "ok")) {
      // Server hat das Workout übernommen und ausgewertet (oder kennt bereits einen neueren Stand).
      touched.set(w.id, null);
      setState({ outbox: state.outbox.filter((o) => o.id !== w.id), finalized: [...state.finalized, w.id] });
    }
  }
  const latest = read<Record<string, string>>(scoped(SYNCED_KEY, scope), {});
  for (const [id, v] of touched) {
    if (v) latest[id] = v;
    else delete latest[id];
  }
  write(scoped(SYNCED_KEY, scope), latest);
  const sentNow = read<Record<string, string>>(scoped(SENT_KEY, scope), {});
  for (const [id, v] of touched) if (!v) delete sentNow[id];
  write(scoped(SENT_KEY, scope), Object.keys(sentNow).length ? sentNow : null);
  // Während der Übertragung neu entstandene Änderungen erneut einplanen.
  const stillDirty = state.active && !state.active.editOf && !state.conflict && latest[state.active.id] !== state.active.updatedAt;
  setState({ sync: failure ?? (stillDirty || state.outbox.length ? "pending" : "idle") });
  if (stillDirty && !failure) scheduleSync();
  scheduleRetry(failure);
}

/**
 * Wiederholung mit wachsendem Abstand bei Netz- oder Serverfehlern. Bei abgelaufener Anmeldung
 * oder falschem Konto wird nicht automatisch wiederholt (Nutzer muss handeln); die Daten bleiben lokal.
 */
function scheduleRetry(failure: SyncState | null) {
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  if (failure !== "offline" && failure !== "error") {
    retryAttempt = 0;
    return;
  }
  const delay = RETRY_DELAYS_MS[Math.min(retryAttempt, RETRY_DELAYS_MS.length - 1)];
  retryAttempt++;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void syncNow();
  }, delay);
}
