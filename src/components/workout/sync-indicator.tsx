"use client";

import { Check, CloudOff, Loader2, TriangleAlert } from "lucide-react";
import { useEffect } from "react";
import { syncNow } from "@/lib/workout/store";
import { useWorkoutStore } from "./use-workout";

const RETRY_MS = 30_000;

/** Überträgt ausstehende Workouts im Hintergrund (beim Laden, online, periodisch). */
export function WorkoutSyncer() {
  const { sync, outbox, active } = useWorkoutStore();
  const pending = outbox.length > 0 || Boolean(active) || sync !== "idle";
  useEffect(() => {
    if (!pending) return;
    void syncNow();
    const t = setInterval(() => void syncNow(), RETRY_MS);
    return () => clearInterval(t);
  }, [pending]);
  return null;
}

export function SyncIndicator() {
  const { sync } = useWorkoutStore();
  const map = {
    idle: { icon: Check, text: "Gespeichert", cls: "text-muted" },
    pending: { icon: Loader2, text: "Speichert …", cls: "text-muted" },
    syncing: { icon: Loader2, text: "Speichert …", cls: "text-muted" },
    offline: { icon: CloudOff, text: "Offline – auf dem Gerät gesichert", cls: "text-warning" },
    error: { icon: TriangleAlert, text: "Übertragung fehlgeschlagen – wird wiederholt", cls: "text-warning" },
    auth: { icon: TriangleAlert, text: "Bitte erneut anmelden, Daten bleiben gesichert", cls: "text-danger" },
  } as const;
  const { icon: Icon, text, cls } = map[sync];
  return (
    <span className={`inline-flex items-center gap-1 text-xs ${cls}`} role="status" aria-live="polite">
      <Icon className={`h-3.5 w-3.5 ${sync === "syncing" || sync === "pending" ? "animate-spin" : ""}`} aria-hidden />
      {text}
    </span>
  );
}
