"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CustomExerciseForm } from "@/components/training/custom-exercise-form";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import type { Exercise } from "@/lib/domain/exercises/types";
import { refreshCustomExercises } from "@/lib/workout/custom-exercises";
import { removeCustomExercise, restoreCustomExercise } from "@/server/custom-exercise-actions";

/** Bearbeiten, Entfernen (bzw. Archivieren) und Wiederherstellen einer eigenen Übung. */
export function CustomExerciseActions({ exercise }: { exercise: Exercise }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const remove = () =>
    start(async () => {
      const res = await removeCustomExercise(exercise.id);
      if (!res.ok) return setMessage(res.message);
      await refreshCustomExercises();
      if (res.archived) {
        setConfirm(false);
        setMessage("Archiviert: Die Übung kommt in deinem Verlauf vor und bleibt dort sichtbar, erscheint aber nicht mehr in Suche und Auswahl.");
        router.refresh();
      } else router.push("/training/exercises");
    });
  const restore = () =>
    start(async () => {
      const res = await restoreCustomExercise(exercise.id);
      if (!res.ok) return setMessage(res.message);
      await refreshCustomExercises();
      setMessage(null);
      router.refresh();
    });

  return (
    <div className="space-y-3">
      {message ? <Notice>{message}</Notice> : null}
      {exercise.archived ? (
        <Button variant="secondary" className="w-full" disabled={pending} onClick={restore}>
          Wiederherstellen
        </Button>
      ) : (
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={() => setEditing(true)}>
            Bearbeiten
          </Button>
          {confirm ? (
            <Button variant="danger" className="flex-1" disabled={pending} onClick={remove}>
              {pending ? "Entfernt …" : "Wirklich entfernen"}
            </Button>
          ) : (
            <Button variant="ghost" className="flex-1" onClick={() => setConfirm(true)}>
              Entfernen
            </Button>
          )}
        </div>
      )}
      <Sheet open={editing} onClose={() => setEditing(false)} title="Übung bearbeiten">
        {editing ? (
          <CustomExerciseForm
            existing={exercise}
            onCancel={() => setEditing(false)}
            onSaved={() => {
              setEditing(false);
              router.refresh();
            }}
          />
        ) : null}
      </Sheet>
    </div>
  );
}
