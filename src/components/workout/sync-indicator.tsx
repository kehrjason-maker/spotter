"use client";

import { Check, CloudOff, Loader2, TriangleAlert } from "lucide-react";
import { useEffect } from "react";
import { bindUser, syncNow } from "@/lib/workout/store";
import { useWorkoutStore } from "./use-workout";

const RETRY_MS = 30_000;

/**
 * Ordnet lokale Trainingsdaten dem angemeldeten Konto zu und überträgt ausstehende
 * Workouts im Hintergrund (beim Laden, online, periodisch).
 */
export function WorkoutSyncer() {
  const { sync, outbox, active } = useWorkoutStore();
  useEffect(() => {
    // Supabase-Client und eigene Übungen erst nach dem ersten Bild nachladen: Sie gehören nicht ins
    // Startpaket jeder Seite (ca. 100 KB komprimiert), werden aber nur für die Kontozuordnung gebraucht.
    let unsubscribe: (() => void) | undefined;
    let cancelled = false;
    void Promise.all([import("@/lib/supabase/client"), import("@/lib/workout/custom-exercises")]).then(([{ createClient }, { bindCustomExercisesUser }]) => {
      if (cancelled) return;
      const sb = createClient();
      // Liest die lokale Sitzung (funktioniert auch offline); bei Kontowechsel neu zuordnen.
      const bind = (uid: string) => {
        bindUser(uid);
        bindCustomExercisesUser(uid);
      };
      void sb.auth.getSession().then(({ data }) => {
        if (data.session?.user.id) bind(data.session.user.id);
      });
      const { data } = sb.auth.onAuthStateChange((_event, session) => {
        if (session?.user.id) bind(session.user.id);
      });
      unsubscribe = () => data.subscription.unsubscribe();
    });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);
  const pending = outbox.length > 0 || Boolean(active) || sync !== "idle";
  useEffect(() => {
    if (!pending) return;
    void syncNow();
    const t = setInterval(() => void syncNow(), RETRY_MS);
    return () => clearInterval(t);
  }, [pending]);
  return null;
}

/** `compact`: Normalzustände (gespeichert, speichert) nur als Symbol; Warnungen immer mit Text. */
export function SyncIndicator({ compact }: { compact?: boolean } = {}) {
  const { sync: raw, conflict } = useWorkoutStore();
  const sync = conflict?.kind === "newer_remote" ? "conflict" : raw;
  const map = {
    idle: { icon: Check, text: "Gespeichert", cls: "text-muted" },
    // Auf dem Gerät ist der Satz bereits sicher; offen ist nur die Übertragung.
    pending: { icon: Loader2, text: "Wird synchronisiert …", cls: "text-muted" },
    syncing: { icon: Loader2, text: "Wird synchronisiert …", cls: "text-muted" },
    offline: { icon: CloudOff, text: "Offline – auf dem Gerät gesichert", cls: "text-warning" },
    error: { icon: TriangleAlert, text: "Noch nicht übertragen – auf dem Gerät gesichert, wird wiederholt", cls: "text-warning" },
    auth: { icon: TriangleAlert, text: "Bitte erneut anmelden, Daten bleiben gesichert", cls: "text-danger" },
    conflict: { icon: TriangleAlert, text: "Anderer Stand auf einem Gerät – bitte wählen", cls: "text-warning" },
    wrong_user: { icon: TriangleAlert, text: "Anderes Konto angemeldet – Daten bleiben auf dem Gerät", cls: "text-danger" },
  } as const;
  const { icon: Icon, text, cls } = map[sync];
  if (sync === "auth")
    return (
      <a href="/login" className={`inline-flex items-center gap-1 text-xs underline ${cls}`} role="status" aria-live="polite">
        <Icon className="h-3.5 w-3.5" aria-hidden />
        {text}
      </a>
    );
  const quiet = compact && (sync === "idle" || sync === "pending" || sync === "syncing");
  return (
    <span className={`inline-flex items-center gap-1 text-xs ${cls}`} role="status" aria-live="polite" title={quiet ? text : undefined}>
      <Icon className={`h-3.5 w-3.5 ${sync === "syncing" || sync === "pending" ? "animate-spin" : ""}`} aria-hidden />
      {quiet ? <span className="sr-only">{text}</span> : text}
    </span>
  );
}
