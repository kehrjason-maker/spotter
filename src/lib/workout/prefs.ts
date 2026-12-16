"use client";

/**
 * Geräte-Einstellungen für den Trainingsmodus (keine Gesundheitsdaten, daher lokal):
 * - Anstrengungsskala: RIR (Wiederholungen in Reserve) oder RPE (= 10 − RIR). Gespeichert wird immer RIR.
 * - Signalton und Vibration am Ende der Satzpause.
 * - RIR-Spalte ein-/ausblenden (optionales RIR-Tracking).
 * - Scheibenrechner: Gewicht der Langhantel- und SZ-Stange und die vorhandenen Scheiben.
 */
import { useSyncExternalStore } from "react";
import { DEFAULT_PLATES_KG } from "@/lib/domain/workout/plates";

export interface WorkoutPrefs {
  effortScale: "rir" | "rpe";
  restSound: boolean;
  restVibrate: boolean;
  showRir: boolean;
  barKg: number;
  ezBarKg: number;
  plates: number[];
}

const KEY = "spotter-workout-prefs-v1";
const DEFAULTS: WorkoutPrefs = { effortScale: "rir", restSound: true, restVibrate: true, showRir: true, barKg: 20, ezBarKg: 10, plates: DEFAULT_PLATES_KG };
const listeners = new Set<() => void>();
let cache: WorkoutPrefs | null = null;

function load(): WorkoutPrefs {
  if (cache) return cache;
  try {
    cache = { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<WorkoutPrefs>) };
  } catch {
    cache = DEFAULTS;
  }
  return cache;
}

export function setWorkoutPrefs(patch: Partial<WorkoutPrefs>) {
  cache = { ...load(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    /* nur für diese Sitzung */
  }
  for (const l of listeners) l();
}

export function useWorkoutPrefs(): WorkoutPrefs {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    load,
    () => DEFAULTS,
  );
}
