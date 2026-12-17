"use client";

/**
 * Lokale Warteschlange für Tagebucheinträge (je Konto getrennt).
 * Jede Änderung liegt sofort auf dem Gerät und wird verzögert übertragen; offline erfasste
 * Einträge gehen nicht verloren. Der Server übernimmt nur neuere Stände (idempotent).
 */
import { clearDays, mergeSyncedEntries } from "./day-store";
import { clearFoodPrefs } from "./favorites";
import { clearSelections } from "./selection-store";
import { useSyncExternalStore } from "react";
import type { DiaryEntry } from "@/lib/domain/nutrition/diary";
import { currentOwner } from "@/lib/workout/store";
import { syncDiary } from "@/server/food-actions";
import { reportClientError } from "@/lib/telemetry/client";

const KEY = "spotter-diary-outbox-v1";
const DELAY_MS = 800;

export type DiarySyncState = "idle" | "pending" | "syncing" | "offline" | "error" | "auth";
interface Snapshot {
  pending: DiaryEntry[];
  /** In dieser Sitzung bereits übertragene Einträge (neueste zuerst), für „zuletzt verwendet“. */
  synced: DiaryEntry[];
  sync: DiarySyncState;
}

const EMPTY: Snapshot = { pending: [], synced: [], sync: "idle" };
let state: Snapshot = EMPTY;
let scope: string | null | undefined;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;
let inFlight: Promise<void> | null = null;

const key = (uid: string | null) => (uid ? `${KEY}:${uid}` : KEY);

/** Lädt die Warteschlange des aktuell zugeordneten Kontos (wechselt bei Kontowechsel mit). */
function load() {
  if (typeof window === "undefined") return;
  const owner = currentOwner();
  if (owner === scope) return;
  scope = owner;
  try {
    state = { pending: JSON.parse(localStorage.getItem(key(owner)) ?? "[]") as DiaryEntry[], synced: [], sync: "idle" };
  } catch {
    state = EMPTY;
  }
}

function persist() {
  try {
    if (state.pending.length) localStorage.setItem(key(scope ?? null), JSON.stringify(state.pending));
    else localStorage.removeItem(key(scope ?? null));
  } catch {
    /* Speicher voll: bleibt im Arbeitsspeicher */
  }
}

function set(patch: Partial<Snapshot>) {
  state = { ...state, ...patch };
  if ("pending" in patch) persist();
  for (const l of listeners) l();
}

function subscribe(l: () => void) {
  load();
  listeners.add(l);
  // Nach Neuladen oder Zurück über eine Seitengrenze: offene Einträge der Warteschlange nachsenden.
  if (state.pending.length && !timer && !inFlight) timer = setTimeout(() => void syncDiaryNow(), DELAY_MS);
  const onOnline = () => void syncDiaryNow();
  window.addEventListener("online", onOnline);
  return () => {
    listeners.delete(l);
    window.removeEventListener("online", onOnline);
  };
}

function getSnapshot() {
  load();
  return state;
}

export function useDiaryStore(): Snapshot {
  return useSyncExternalStore(subscribe, getSnapshot, () => EMPTY);
}

/** Speichert neue oder geänderte Einträge lokal und überträgt sie. */
export function saveEntries(entries: DiaryEntry[]) {
  load();
  const map = new Map(state.pending.map((e) => [e.id, e]));
  for (const e of entries) map.set(e.id, e);
  set({ pending: [...map.values()], sync: "pending" });
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void syncDiaryNow(), DELAY_MS);
}

export function syncDiaryNow(): Promise<void> {
  load();
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (inFlight) return inFlight.then(() => syncDiaryNow());
  inFlight = run().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function run() {
  const batch = state.pending.slice(0, 100);
  if (!batch.length) return set({ sync: "idle" });
  if (navigator.onLine === false) return set({ sync: "offline" });
  const owner = scope ?? null;
  set({ sync: "syncing" });
  let res;
  try {
    res = await syncDiary(batch, owner);
  } catch {
    return set({ sync: "offline" });
  }
  if (owner !== (scope ?? null)) return;
  if (!res.ok) {
    if (res.reason !== "auth") reportClientError("food_sync_failed", `${res.reason} (${batch.length} Einträge)`);
    // Ungültige Einträge nicht endlos wiederholen (z. B. fremde ID); alles andere bleibt erhalten.
    if (res.reason === "invalid") {
      console.error("Tagebucheintrag ungültig, verworfen");
      set({ pending: state.pending.filter((e) => !batch.includes(e)), sync: "error" });
    } else set({ sync: res.reason === "error" ? "error" : "auth" });
    return;
  }
  const done = new Set([...res.applied, ...res.stale]);
  // Nur entfernen, wenn sich der Eintrag während der Übertragung nicht erneut geändert hat.
  const sent = new Map(batch.map((e) => [e.id, e.updatedAt]));
  const rest = state.pending.filter((e) => !(done.has(e.id) && sent.get(e.id) === e.updatedAt));
  const applied = new Set(res.applied);
  const appliedEntries = batch.filter((e) => applied.has(e.id));
  mergeSyncedEntries(appliedEntries);
  const synced = [...appliedEntries, ...state.synced.filter((e) => !applied.has(e.id))].slice(0, 100);
  set({ pending: rest, synced, sync: rest.length ? "pending" : "idle" });
  if (rest.length) timer = setTimeout(() => void syncDiaryNow(), DELAY_MS);
}

/** Abmelden/Konto löschen: lokale Tagebuchdaten entfernen. */
export function clearLocalDiary() {
  clearSelections();
  clearFoodPrefs();
  clearDays();
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(KEY)) localStorage.removeItem(k);
  } catch {
    /* ignorieren */
  }
  state = EMPTY;
  scope = undefined;
  for (const l of listeners) l();
}
