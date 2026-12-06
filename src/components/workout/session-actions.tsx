"use client";

import { Pencil, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { workoutForEdit, type StoredSession } from "@/lib/domain/workout/session";
import { startEdit } from "@/lib/workout/store";
import { deleteWorkout } from "@/server/workout-actions";
import { useWorkoutStore } from "./use-workout";

/** Korrigieren oder Löschen eines gespeicherten Trainings. */
export function SessionActions({ session }: { session: StoredSession }) {
  const router = useRouter();
  const { active } = useWorkoutStore();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <div className="space-y-3">
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {active && active.id !== session.id ? <Notice>Beende zuerst das laufende Training, um dieses zu korrigieren.</Notice> : null}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          size="sm"
          disabled={Boolean(active && active.id !== session.id)}
          onClick={() => {
            if (active?.id === session.id || startEdit(workoutForEdit(session, new Date().toISOString()))) router.push("/workout");
          }}
        >
          <Pencil className="h-4 w-4" /> Korrigieren
        </Button>
        {!confirmDelete ? (
          <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(true)}>
            <Trash2 className="h-4 w-4" /> Löschen
          </Button>
        ) : (
          <Button
            variant="danger"
            size="sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const res = await deleteWorkout(session.id).catch(() => ({ ok: false }));
              setBusy(false);
              if (res.ok) router.push("/training/history");
              else setError("Löschen fehlgeschlagen. Bitte prüfe deine Verbindung.");
            }}
          >
            <Trash2 className="h-4 w-4" /> Endgültig löschen
          </Button>
        )}
      </div>
      {confirmDelete ? <p className="text-xs text-muted">Das Training samt Rekorden wird gelöscht. Das lässt sich nicht rückgängig machen.</p> : null}
    </div>
  );
}
