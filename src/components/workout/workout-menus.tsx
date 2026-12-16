"use client";

import { ArrowDown, ArrowUp, Bell, BellOff, GripVertical, Link2, ListOrdered, Pause, Repeat, RotateCcw, SkipForward, Trash2, Vibrate } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { useSortable } from "@/components/ui/sortable";
import { ExerciseThumb } from "@/components/training/exercise-thumb";
import { cn } from "@/lib/cn";
import { formatDecimalDe } from "@/lib/dates";
import { getExercise, loadModeOf } from "@/lib/domain/exercises/catalog";
import { moveItem } from "@/lib/domain/training/reorder";
import { activeSeconds, completedWorkingSets, exerciseState, startTimeError, type ExercisePref, type Workout, type WorkoutExercise } from "@/lib/domain/workout/session";
import { dispatch } from "@/lib/workout/store";
import { setWorkoutPrefs, useWorkoutPrefs } from "@/lib/workout/prefs";
import { primeAudio } from "@/lib/workout/signal";
import { saveExercisePref } from "@/server/workout-actions";
import { formatClock } from "./use-workout";

const item = "flex min-h-12 w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left text-[15px] hover:bg-surface-2 disabled:opacity-40";

export function ExerciseMenu({
  ex,
  isLast,
  inSuperset,
  pref,
  onReplace,
  onReorder,
  onClose,
}: {
  ex: WorkoutExercise;
  isLast: boolean;
  inSuperset: boolean;
  pref: ExercisePref | null;
  onReplace: () => void;
  onReorder: () => void;
  onClose: () => void;
}) {
  const info = getExercise(ex.exerciseId);
  const hasDone = completedWorkingSets(ex).length > 0;
  const act = (fn: () => void) => () => {
    fn();
    onClose();
  };
  return (
    <div className="space-y-1">
      {info?.instructionsDe ? <p className="mb-2 text-[13px] text-muted">{info.instructionsDe}</p> : null}
      <button type="button" className={item} onClick={onReplace}>
        <Repeat className="h-5 w-5 text-muted" /> Übung ersetzen
      </button>
      <button type="button" className={item} onClick={act(() => dispatch({ type: "skipExercise", exerciseId: ex.id, skipped: !ex.skipped }))}>
        <SkipForward className="h-5 w-5 text-muted" /> {ex.skipped ? "Wieder aufnehmen" : "Überspringen"}
      </button>
      <button type="button" className={item} onClick={onReorder}>
        <ListOrdered className="h-5 w-5 text-muted" /> Reihenfolge ändern
      </button>
      <button type="button" className={item} disabled={isLast && !inSuperset} onClick={act(() => dispatch({ type: "toggleSuperset", exerciseId: ex.id }))}>
        <Link2 className="h-5 w-5 text-muted" /> {inSuperset ? "Aus Supersatz lösen" : "Mit nächster Übung als Supersatz"}
      </button>
      <button type="button" className={cn(item, "text-danger")} disabled={hasDone} onClick={act(() => dispatch({ type: "removeExercise", exerciseId: ex.id }))}>
        <Trash2 className="h-5 w-5" /> Aus diesem Training entfernen
      </button>
      {hasDone ? <p className="px-2 text-xs text-muted">Übungen mit erledigten Sätzen können nicht entfernt werden.</p> : null}
      <label className="block pt-2">
        <span className="mb-1.5 block text-sm font-medium">Notiz zur Übung</span>
        <input
          defaultValue={ex.notes}
          maxLength={1000}
          onBlur={(e) => e.target.value !== ex.notes && dispatch({ type: "setExerciseNotes", exerciseId: ex.id, notes: e.target.value })}
          className="h-11 w-full rounded-xl border border-border bg-surface-2 px-3 text-[16px] focus:border-primary focus:outline-none"
          placeholder="z. B. heute Schulter gemerkt"
        />
        <span className="mt-1 block text-xs text-muted">Gilt nur für dieses Training.</span>
      </label>
      <ExercisePrefForm key={ex.exerciseId} exerciseId={ex.exerciseId} planRest={ex.plan?.restSeconds ?? null} pref={pref} />
    </div>
  );
}

const REST_CHOICES = [30, 45, 60, 75, 90, 120, 150, 180, 240, 300];

/** Eigene Standardpause und dauerhafte Notiz: gespeichert im Konto, gilt für alle künftigen Trainings. */
function ExercisePrefForm({ exerciseId, planRest, pref }: { exerciseId: string; planRest: number | null; pref: ExercisePref | null }) {
  const mode = loadModeOf(exerciseId);
  const defaultIncrement = getExercise(exerciseId)?.loadIncrementKg ?? 2.5;
  const [rest, setRest] = useState<string>(pref?.restSeconds != null ? String(pref.restSeconds) : "");
  const [note, setNote] = useState(pref?.note ?? "");
  const [inc, setInc] = useState<string>(pref?.incrementKg != null ? String(pref.incrementKg) : "");
  const [state, setState] = useState<{ kind: "idle" | "saving" | "saved" } | { kind: "error"; message: string }>({ kind: "idle" });
  const choices = [...new Set([...REST_CHOICES, ...(pref?.restSeconds != null ? [pref.restSeconds] : [])])].sort((a, b) => a - b);
  const select = "h-11 w-full rounded-xl border border-border bg-surface-2 px-3 text-[16px] focus:border-primary focus:outline-none";
  return (
    <form
      className="mt-3 space-y-2 border-t border-border pt-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const next: ExercisePref = { restSeconds: rest === "" ? null : Number(rest), note: note.trim() || null, incrementKg: inc === "" ? null : Number(inc) };
        setState({ kind: "saving" });
        try {
          const res = await saveExercisePref({ exerciseId, ...next });
          if (!res.ok) return setState({ kind: "error", message: res.message ?? "Speichern fehlgeschlagen." });
          dispatch({ type: "setExercisePref", exerciseId, pref: next });
          setState({ kind: "saved" });
        } catch {
          setState({ kind: "error", message: "Keine Verbindung. Dauerhafte Einstellungen lassen sich nur online speichern." });
        }
      }}
    >
      <p className="text-sm font-medium">Für diese Übung merken</p>
      <label className="block">
        <span className="mb-1 block text-[13px] text-muted">Standardpause</span>
        <select value={rest} onChange={(e) => setRest(e.target.value)} aria-label="Standardpause" className={select}>
          <option value="">{planRest !== null ? `Wie im Plan (${formatClock(planRest)})` : "Standard (1:30)"}</option>
          {choices.map((c) => (
            <option key={c} value={c}>
              {formatClock(c)}
            </option>
          ))}
        </select>
      </label>
      {mode === "load" || mode === "assisted" ? (
        <label className="block">
          <span className="mb-1 block text-[13px] text-muted">Kleinste Gewichtsstufe an deinem Gerät</span>
          <select value={inc} onChange={(e) => setInc(e.target.value)} aria-label="Kleinste Gewichtsstufe" className={select}>
            <option value="">Standard der Übung ({formatDecimalDe(defaultIncrement)} kg)</option>
            {[0.5, 1, 1.25, 2, 2.5, 4, 5, 7, 10].map((c) => (
              <option key={c} value={c}>
                {formatDecimalDe(c)} kg
              </option>
            ))}
          </select>
          <span className="mt-1 block text-[12px] text-muted">Empfehlungen runden auf diese Stufe (z. B. 5 kg Steckgewicht, 1,25 kg Scheiben).</span>
        </label>
      ) : null}
      <label className="block">
        <span className="mb-1 block text-[13px] text-muted">Dauerhafte Notiz</span>
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={500}
          aria-label="Dauerhafte Notiz"
          className={select}
          placeholder="z. B. Sitzhöhe 4, enger Griff"
        />
      </label>
      {state.kind === "error" ? <p className="text-sm text-danger">{state.message}</p> : null}
      {state.kind === "saved" ? <p className="text-sm text-primary">Gespeichert – gilt ab jetzt für alle Trainings.</p> : null}
      <Button type="submit" size="sm" variant="secondary" disabled={state.kind === "saving"}>
        {state.kind === "saving" ? "Wird gespeichert …" : "Merken"}
      </Button>
    </form>
  );
}

/** Übungen während des Trainings umsortieren: gedrückt halten und ziehen, oder per Pfeil. */
export function ReorderSheet({ open, onClose, workout }: { open: boolean; onClose: () => void; workout: Workout }) {
  const ids = workout.exercises.map((e) => e.id);
  const { itemProps } = useSortable({ ids, onReorder: (order) => dispatch({ type: "reorderExercises", order }) });
  const move = (i: number, dir: -1 | 1) => dispatch({ type: "reorderExercises", order: moveItem(ids, i, i + dir) });
  return (
    <Sheet open={open} onClose={onClose} title="Reihenfolge ändern">
      <p className="mb-2 text-[13px] text-muted">Übung gedrückt halten und an die neue Stelle ziehen. Eingetragene Sätze bleiben erhalten.</p>
      <ol className="space-y-1.5">
        {workout.exercises.map((ex, i) => {
          const info = getExercise(ex.exerciseId);
          const state = exerciseState(ex);
          return (
            <li key={ex.id} {...itemProps(ex.id)} className="flex items-center gap-2 rounded-xl bg-surface-2 py-1.5 pl-1 pr-1">
              <span data-drag-handle className="grid h-11 w-8 shrink-0 cursor-grab touch-none place-items-center text-muted" aria-hidden>
                <GripVertical className="h-5 w-5" />
              </span>
              <ExerciseThumb exercise={info} size="xs" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-medium">{info?.nameDe ?? ex.exerciseId}</span>
                <span className="block text-[12px] text-muted">
                  {state === "done" ? "erledigt" : state === "partial" ? "angefangen" : state === "skipped" ? "übersprungen" : "offen"}
                </span>
              </span>
              <button type="button" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`${info?.nameDe ?? "Übung"} nach oben`} className="grid h-10 w-10 place-items-center rounded-lg text-muted hover:bg-surface disabled:opacity-30">
                <ArrowUp className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={i === ids.length - 1}
                onClick={() => move(i, 1)}
                aria-label={`${info?.nameDe ?? "Übung"} nach unten`}
                className="grid h-10 w-10 place-items-center rounded-lg text-muted hover:bg-surface disabled:opacity-30"
              >
                <ArrowDown className="h-4 w-4" />
              </button>
            </li>
          );
        })}
      </ol>
    </Sheet>
  );
}

function Switch({ on }: { on: boolean }) {
  return (
    <span aria-hidden className={cn("relative h-6 w-10 shrink-0 rounded-full transition-colors", on ? "bg-primary" : "bg-border")}>
      <span className={cn("absolute top-0.5 size-5 rounded-full bg-white transition-transform", on ? "translate-x-[18px]" : "translate-x-0.5")} />
    </span>
  );
}

/** Ein Einstellungsmenü für das laufende Training. Destruktive Aktionen mit eigener Bestätigung. */
export function SettingsSheet({
  open,
  onClose,
  workout: w,
  now,
  onFinish,
  onAbort,
}: {
  open: boolean;
  onClose: () => void;
  workout: Workout;
  now: number;
  onFinish: () => void;
  onAbort: () => void;
}) {
  const prefs = useWorkoutPrefs();
  const [confirmReset, setConfirmReset] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const elapsed = activeSeconds(w, new Date(now).toISOString()) ?? 0;
  const start = new Date(w.startedAt);
  const hhmm = `${String(start.getHours()).padStart(2, "0")}:${String(start.getMinutes()).padStart(2, "0")}`;
  const toggle = "flex min-h-12 w-full items-center justify-between gap-3 rounded-lg px-2 text-left text-[15px] hover:bg-surface-2";
  return (
    <Sheet
      open={open}
      onClose={() => {
        setConfirmReset(false);
        onClose();
      }}
      title="Training"
      footer={
        <div className="flex gap-2">
          {w.editOf ? null : (
            <Button size="lg" variant="ghost" className="flex-1 px-3 text-danger" onClick={onAbort}>
              Training abbrechen
            </Button>
          )}
          <Button size="lg" className="flex-[2]" onClick={onFinish}>
            {w.editOf ? "Korrektur speichern" : "Abschließen"}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <label className="block">
          <span className="mb-1 block text-[13px] text-muted">Name</span>
          <input
            key={w.name}
            defaultValue={w.name}
            maxLength={80}
            onBlur={(e) => dispatch({ type: "renameWorkout", name: e.target.value })}
            className="h-11 w-full rounded-xl border border-border bg-surface-2 px-3 text-[16px] focus:border-primary focus:outline-none"
          />
        </label>
        {w.editOf ? null : (
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-[13px] text-muted">Startzeit</span>
              <input
                type="time"
                defaultValue={hhmm}
                onChange={(e) => {
                  const [h, m] = e.target.value.split(":").map(Number);
                  if (!Number.isFinite(h) || !Number.isFinite(m)) return;
                  const next = new Date(start);
                  next.setHours(h, m, 0, 0);
                  // Uhrzeit nach „jetzt“ meint den Vortag (z. B. Training über Mitternacht).
                  if (next.getTime() > now) next.setDate(next.getDate() - 1);
                  const iso = next.toISOString();
                  const error = startTimeError(w, iso, new Date().toISOString());
                  setStartError(error);
                  if (!error) dispatch({ type: "setStartedAt", startedAt: iso });
                }}
                className="h-11 w-full rounded-xl border border-border bg-surface-2 px-3 text-[16px] tabular focus:border-primary focus:outline-none"
              />
            </label>
            <div>
              <span className="mb-1 block text-[13px] text-muted">Dauer</span>
              <p className="flex h-11 items-center text-[18px] font-semibold tabular">{formatClock(elapsed)}</p>
            </div>
            {startError ? <p className="col-span-2 text-[13px] text-warning">{startError}</p> : null}
          </div>
        )}

        <div className="border-t border-border pt-2">
          <button type="button" className={toggle} aria-pressed={prefs.showRir} onClick={() => setWorkoutPrefs({ showRir: !prefs.showRir })}>
            <span>
              RIR erfassen
              <span className="block text-[12px] text-muted">Wiederholungen in Reserve je Satz (optional)</span>
            </span>
            <Switch on={prefs.showRir} />
          </button>
          <button
            type="button"
            className={toggle}
            aria-pressed={prefs.restSound}
            onClick={() => {
              primeAudio();
              setWorkoutPrefs({ restSound: !prefs.restSound });
            }}
          >
            <span className="flex items-center gap-2">
              {prefs.restSound ? <Bell className="h-4 w-4 text-muted" /> : <BellOff className="h-4 w-4 text-muted" />} Signalton nach der Pause
            </span>
            <Switch on={prefs.restSound} />
          </button>
          <button type="button" className={toggle} aria-pressed={prefs.restVibrate} onClick={() => setWorkoutPrefs({ restVibrate: !prefs.restVibrate })}>
            <span className="flex items-center gap-2">
              <Vibrate className="h-4 w-4 text-muted" /> Vibration nach der Pause
            </span>
            <Switch on={prefs.restVibrate} />
          </button>
          <p className="px-2 pt-1 text-[12px] text-muted">
            Ton und Vibration kommen, solange Spotter geöffnet ist. Bei gesperrtem Bildschirm läuft die Pause korrekt weiter (gespeicherter Endzeitpunkt), das
            Signal kommt aber erst beim Zurückkehren – eine Web-App darf im Hintergrund nicht zuverlässig klingeln.
          </p>
        </div>

        {w.editOf ? null : (
          <div className="space-y-1 border-t border-border pt-2">
            <button
              type="button"
              className={item}
              onClick={() => {
                dispatch({ type: "pauseWorkout" });
                onClose();
              }}
            >
              <Pause className="h-5 w-5 text-muted" /> Training pausieren
            </button>
            {confirmReset ? (
              <div className="rounded-xl border border-warning/50 p-3">
                <p className="text-[14px]">Alle Häkchen werden entfernt, eingetragene Werte bleiben stehen. Fortfahren?</p>
                <div className="mt-2 flex gap-2">
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => {
                      dispatch({ type: "resetWorkout" });
                      setConfirmReset(false);
                      onClose();
                    }}
                  >
                    Zurücksetzen
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setConfirmReset(false)}>
                    Abbrechen
                  </Button>
                </div>
              </div>
            ) : (
              <button type="button" className={item} onClick={() => setConfirmReset(true)}>
                <RotateCcw className="h-5 w-5 text-muted" /> Training zurücksetzen
              </button>
            )}
          </div>
        )}

        <label className="block border-t border-border pt-3">
          <span className="mb-1.5 block text-sm font-medium">Notiz zum Training</span>
          <textarea
            defaultValue={w.notes}
            onBlur={(e) => e.target.value !== w.notes && dispatch({ type: "setNotes", notes: e.target.value })}
            rows={2}
            maxLength={2000}
            className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-[16px] focus:border-primary focus:outline-none"
            placeholder="z. B. Schlaf, Tagesform, Schmerzen"
          />
        </label>
      </div>
    </Sheet>
  );
}
