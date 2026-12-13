"use client";

import { ArrowDown, ArrowUp, Bell, BellOff, Check, ChevronLeft, Info, Link2, Loader2, MoreHorizontal, Pause, Play, Plus, Repeat, SkipForward, Trash2, Undo2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import { countDe, formatDecimalDe, formatNumberDe } from "@/lib/dates";
import { getExercise, loadModeOf } from "@/lib/domain/exercises/catalog";
import { useCustomExercises } from "@/lib/workout/custom-exercises";
import {
  activeSeconds,
  completedWorkingSets,
  currentSet,
  implausibleWeight,
  openWorkingSets,
  plannedFromWorkout,
  restSecondsFor,
  rirToRpe,
  rpeToRir,
  supersetLabels,
  workoutStatus,
  workoutTotals,
  type ExercisePref,
  type Workout,
  type WorkoutExercise,
  type WorkoutSet,
  type PreviousSet,
} from "@/lib/domain/workout/session";
import { checkSetInput, type SetInputField } from "@/lib/domain/workout/set-input";
import { describeSet, isNumberedSet, SET_TYPE_INFO, SET_TYPES, type LoadMode, type SetType } from "@/lib/domain/workout/sets";
import { acceptRemote, dismissConflict, dispatch, dropLocal, finishWorkout, keepLocal, saveEdit, type WorkoutConflict } from "@/lib/workout/store";
import { setWorkoutPrefs, useWorkoutPrefs } from "@/lib/workout/prefs";
import { beep, primeAudio } from "@/lib/workout/signal";
import { discardWorkout, getLastPerformance, loadWorkoutForResume, openSessionsForResume, saveExercisePref } from "@/server/workout-actions";
import type { OpenSession } from "@/server/workout-queries";
import { ActiveWorkoutBanner } from "./start-button";
import { ExercisePicker } from "./exercise-picker";
import { SyncIndicator } from "./sync-indicator";
import { formatClock, useNow, useWorkoutStore } from "./use-workout";
import { ExerciseThumb } from "@/components/training/exercise-thumb";

const noopSubscribe = () => () => {};

export function WorkoutScreen() {
  const store = useWorkoutStore();
  // Lokaler Speicher ist erst im Browser verfügbar.
  const hydrated = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  const [done, setDone] = useState<Workout | null>(null);

  if (!hydrated) return <div className="p-6 text-sm text-muted">Training wird geladen …</div>;
  if (done) return <LocalSummary workout={done} />;
  if (!store.active) {
    return (
      <div className="mx-auto max-w-md space-y-4 px-5 pt-[calc(env(safe-area-inset-top)+24px)]">
        <h1 className="text-2xl font-semibold">Kein laufendes Training</h1>
        {store.conflict?.kind === "finished_remote" ? (
          <Notice tone="warning">
            „{store.conflict.name}“ wurde auf einem anderen Gerät beendet und gespeichert. Den Stand findest du im Verlauf.{" "}
            <button type="button" className="underline" onClick={dismissConflict}>
              Ausblenden
            </button>
          </Notice>
        ) : null}
        {store.outbox.length ? (
          <Notice tone="warning">
            {store.outbox.length === 1 ? "Ein beendetes Training wartet" : `${store.outbox.length} beendete Trainings warten`} auf die Übertragung. Sie werden
            gesendet, sobald du online bist.
          </Notice>
        ) : null}
        <RemoteOpenSessions />
        <p className="text-[15px] text-muted">Starte ein Training über „Heute“ oder „Training“.</p>
        <ButtonLink href="/today">Zu Heute</ButtonLink>
      </div>
    );
  }
  return (
    <>
      {store.conflict?.kind === "newer_remote" ? <ConflictBanner conflict={store.conflict} /> : null}
      <ActiveWorkout workout={store.active} onFinished={setDone} />
    </>
  );
}

/** Ein anderes Gerät hat dasselbe Training weitergeführt: der Nutzer entscheidet, welcher Stand gilt. */
function ConflictBanner({ conflict }: { conflict: Extract<WorkoutConflict, { kind: "newer_remote" }> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function loadRemote() {
    setBusy(true);
    setError(null);
    try {
      const res = await loadWorkoutForResume(conflict.workoutId);
      if (res.ok) acceptRemote(res.workout);
      else setError(res.message);
    } catch {
      setError("Keine Verbindung. Versuche es gleich noch einmal.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="sticky top-0 z-40 border-b border-warning/40 bg-bg px-3 pb-3 pt-[calc(env(safe-area-inset-top)+8px)]" role="alert">
      <p className="text-[15px] font-medium">Dieses Training wurde auf einem anderen Gerät weitergeführt.</p>
      <p className="mt-0.5 text-[13px] text-muted">Welcher Stand soll gelten? Der andere Stand wird dabei ersetzt.</p>
      {error ? <p className="mt-1 text-[13px] text-danger">{error}</p> : null}
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" disabled={busy} onClick={loadRemote}>
          {busy ? "Lädt …" : "Stand vom anderen Gerät laden"}
        </Button>
        <Button size="sm" variant="secondary" disabled={busy} onClick={keepLocal}>
          Diesen Stand behalten
        </Button>
      </div>
    </div>
  );
}

function ActiveWorkout({ workout: w, onFinished }: { workout: Workout; onFinished: (w: Workout) => void }) {
  // Eigene Übungen: Namen aktualisieren, sobald der lokale Speicher bzw. die Datenbank sie geliefert hat.
  useCustomExercises();
  const router = useRouter();
  const now = useNow(true);
  const elapsed = activeSeconds(w, new Date(now).toISOString()) ?? 0;
  const [picker, setPicker] = useState<{ mode: "add" } | { mode: "replace"; exerciseId: string; current: string } | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [setMenu, setSetMenu] = useState<{ exId: string; setId: string } | null>(null);
  const [finishOpen, setFinishOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [finishError, setFinishError] = useState<string | null>(null);
  useWakeLock();

  const isEdit = Boolean(w.editOf);
  const totals = workoutTotals(w, new Date(now).toISOString());
  const open = openWorkingSets(w);
  const anyDone = totals.workingSets > 0;
  // Vorschau des Ergebnisses beim Beenden: dieselbe Statuslogik wie die Auswertung auf dem Server.
  const preview = w.isSpontaneous ? null : workoutStatus({ ...w, finishedAt: w.startedAt, abortedByUser: false }, plannedFromWorkout(w));

  const [adding, setAdding] = useState(false);
  async function pick(exerciseId: string) {
    if (adding) return;
    setAdding(true);
    const target = picker;
    setPicker(null);
    let previous: { weightKg: number | null; reps: number }[] = [];
    try {
      previous = await getLastPerformance(exerciseId);
    } catch {
      /* offline: ohne Vorbelegung */
    }
    setAdding(false);
    if (target?.mode === "replace")
      dispatch({
        type: "replaceExercise",
        exerciseId: target.exerciseId,
        newExerciseId: exerciseId,
        previous,
      });
    else dispatch({ type: "addExercise", newExerciseId: exerciseId, previous });
  }

  async function saveCorrection() {
    setBusy(true);
    setFinishError(null);
    try {
      const res = await saveEdit();
      if (res.ok) router.push(`/training/history/${res.id}?edited=1`);
      else setFinishError(res.message);
    } finally {
      setBusy(false);
    }
  }

  function discardCorrection() {
    dropLocal(w.id);
    router.push(`/training/history/${w.id}`);
  }

  async function finish(kind: "finish" | "abort" | "discard") {
    setBusy(true);
    try {
      if (kind === "discard") {
        const id = w.id;
        const res = await discardWorkout(id).catch(() => ({ ok: false }));
        if (!res.ok) {
          setFinishError("Verwerfen ist nur online möglich. Bitte versuche es mit Verbindung erneut.");
          return;
        }
        dropLocal(id);
        router.push("/today");
        return;
      }
      const snapshot = { ...w };
      const { id, finalized } = await finishWorkout({
        aborted: kind === "abort",
      });
      if (finalized) router.push(`/training/history/${id}?done=1`);
      else
        onFinished({
          ...snapshot,
          finishedAt: new Date().toISOString(),
          abortedByUser: kind === "abort",
        });
      setFinishOpen(false);
    } finally {
      setBusy(false);
    }
  }

  const menuExercise = w.exercises.find((e) => e.id === menuFor) ?? null;
  const labels = supersetLabels(w);
  const current = currentSet(w);

  return (
    <div className="workout-root mx-auto min-h-dvh max-w-2xl pb-40">
      <header className="sticky top-0 z-30 border-b border-border bg-bg/95 px-3 pb-2 pt-[calc(env(safe-area-inset-top)+8px)] backdrop-blur">
        <div className="flex items-center gap-2">
          <Link
            href={isEdit ? `/training/history/${w.id}` : "/today"}
            aria-label={isEdit ? "Zurück zum Training" : "Training minimieren"}
            className="grid h-10 w-10 place-items-center rounded-full text-muted hover:bg-surface-2"
          >
            <ChevronLeft className="h-5 w-5" />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[17px] font-semibold">{w.name}</h1>
            <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted tabular">
              {isEdit ? <span className="font-medium text-warning">Korrektur</span> : <span aria-label="Trainingsdauer">{formatClock(elapsed)}</span>}
              <span>·</span>
              <span>
                {totals.workingSets} {totals.workingSets === 1 ? "Satz" : "Sätze"}
              </span>
              {totals.volumeKg ? (
                <>
                  <span>·</span>
                  <span>{formatNumberDe(totals.volumeKg)} kg</span>
                </>
              ) : null}
              {isEdit ? null : (
                <>
                  <span>·</span>
                  {adding ? <span role="status">Lade Vorleistung …</span> : <SyncIndicator />}
                </>
              )}
            </p>
          </div>
          {isEdit ? null : (
            <button
              type="button"
              onClick={() => dispatch({ type: "pauseWorkout" })}
              aria-label="Training pausieren"
              className="grid h-10 w-10 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-text"
            >
              <Pause className="h-5 w-5" />
            </button>
          )}
          {/* Grün nur, wenn Beenden wirklich die nächste Aktion ist; sonst gehört der Fokus dem aktuellen Satz. */}
          <Button size="sm" variant={isEdit || (anyDone && open === 0) ? "primary" : "secondary"} disabled={adding} onClick={() => setFinishOpen(true)}>
            {isEdit ? "Speichern" : "Beenden"}
          </Button>
        </div>
      </header>

      {w.pausedAt && !isEdit && !finishOpen ? (
        <div role="dialog" aria-modal="true" aria-labelledby="paused-title" className="fixed inset-0 z-50 grid place-items-center bg-bg/95 px-6 backdrop-blur">
          <div className="w-full max-w-sm text-center">
            <p id="paused-title" className="text-[22px] font-semibold">
              Training pausiert
            </p>
            <p className="mt-2 text-sm text-muted">
              Trainingsdauer bleibt bei <span className="tabular font-medium text-text">{formatClock(elapsed)}</span> stehen. Die Pausenzeit zählt nicht zur Dauer.
            </p>
            <p className="mt-1 text-[13px] text-muted tabular">Pausiert seit {formatClock(Math.max(0, (now - Date.parse(w.pausedAt)) / 1000))}</p>
            <Button size="lg" className="mt-6 w-full" onClick={() => dispatch({ type: "resumeWorkout" })}>
              <Play className="h-4 w-4" /> Fortsetzen
            </Button>
            <Button
              variant="ghost"
              className="mt-2 w-full"
              onClick={() => setFinishOpen(true)}
            >
              Training beenden
            </Button>
          </div>
        </div>
      ) : null}

      <div className="space-y-3 px-3 pt-3">
        {adding ? <Notice>Übung wird geladen …</Notice> : w.exercises.length === 0 ? <Notice>Füge deine erste Übung hinzu.</Notice> : null}
        {w.exercises.map((ex, i) => (
          <ExerciseCard
            key={ex.id}
            ex={ex}
            index={i}
            onMenu={() => setMenuFor(ex.id)}
            superset={labels.get(ex.id)}
            pref={w.context?.exercisePrefs?.[ex.exerciseId]}
            onSetMenu={(setId) => setSetMenu({ exId: ex.id, setId })}
            currentSetId={current?.exId === ex.id ? current.setId : null}
          />
        ))}
        <Button variant="secondary" className="w-full" disabled={adding} onClick={() => setPicker({ mode: "add" })}>
          <Plus className="h-4 w-4" /> Übung hinzufügen
        </Button>
        <label className="block">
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

      <RestTimer restEndsAt={w.restEndsAt} pausedSeconds={w.restPausedSeconds ?? null} now={now} />

      <ExercisePicker
        open={picker !== null}
        onClose={() => setPicker(null)}
        onPick={pick}
        replacing={picker?.mode === "replace" ? picker.current : null}
        title={picker?.mode === "replace" ? "Übung ersetzen" : "Übung hinzufügen"}
        context={w.context ?? null}
      />

      <Sheet
        open={menuExercise !== null}
        onClose={() => setMenuFor(null)}
        title={menuExercise ? (getExercise(menuExercise.exerciseId)?.nameDe ?? "Übung") : "Übung"}
      >
        {menuExercise ? (
          <ExerciseMenu
            ex={menuExercise}
            isFirst={w.exercises[0]?.id === menuExercise.id}
            isLast={w.exercises.at(-1)?.id === menuExercise.id}
            inSuperset={Boolean(menuExercise.supersetGroup)}
            pref={w.context?.exercisePrefs?.[menuExercise.exerciseId] ?? null}
            onReplace={() => {
              setMenuFor(null);
              setPicker({
                mode: "replace",
                exerciseId: menuExercise.id,
                current: menuExercise.exerciseId,
              });
            }}
            onClose={() => setMenuFor(null)}
          />
        ) : null}
      </Sheet>

      <SetTypeSheet workout={w} target={setMenu} onClose={() => setSetMenu(null)} />

      <Sheet open={finishOpen} onClose={() => !busy && setFinishOpen(false)} title={isEdit ? "Korrektur speichern" : "Training beenden"}>
        {isEdit ? (
          <div className="space-y-3">
            {finishError ? <Notice tone="danger">{finishError}</Notice> : null}
            <p className="text-[15px]">Status, Rekorde und Empfehlungen werden mit den korrigierten Werten neu berechnet.</p>
            <Button size="lg" disabled={busy} onClick={saveCorrection}>
              {busy ? "Wird gespeichert …" : "Änderungen speichern"}
            </Button>
            <Button size="lg" variant="secondary" disabled={busy} onClick={() => setFinishOpen(false)}>
              Weiter bearbeiten
            </Button>
            <Button size="lg" variant="ghost" disabled={busy} onClick={discardCorrection}>
              Korrektur verwerfen
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            {finishError ? <Notice tone="danger">{finishError}</Notice> : null}
            {open > 0 && anyDone ? (
              <p className="text-[15px]">
                Noch <strong>{open}</strong> {open === 1 ? "Satz" : "Sätze"} offen.
                {preview ? (
                  <>
                    {" "}
                    Gespeichert wird es als <strong>{preview.status === "completed" ? "vollständig" : "teilweise absolviert"}</strong> (
                    {Math.round(preview.completionRatio * 100)} % der geplanten Arbeitssätze, ab 90 % vollständig).
                  </>
                ) : null}
              </p>
            ) : null}
            {!anyDone ? <p className="text-[15px]">Du hast noch keinen Arbeitssatz abgehakt.</p> : null}
            {anyDone ? (
              <Button size="lg" disabled={busy} onClick={() => finish("finish")}>
                {busy ? "Wird gespeichert …" : "Training speichern"}
              </Button>
            ) : null}
            <Button size="lg" variant="secondary" disabled={busy} onClick={() => setFinishOpen(false)}>
              Weiter trainieren
            </Button>
            {anyDone ? (
              <Button size="lg" variant="ghost" disabled={busy} onClick={() => finish("abort")}>
                Als abgebrochen speichern
              </Button>
            ) : (
              <Button size="lg" variant="danger" disabled={busy} onClick={() => finish("discard")}>
                Training verwerfen
              </Button>
            )}
          </div>
        )}
      </Sheet>
    </div>
  );
}

function ExerciseCard({
  ex,
  index,
  onMenu,
  superset,
  pref,
  onSetMenu,
  currentSetId,
}: {
  ex: WorkoutExercise;
  index: number;
  onMenu: () => void;
  superset?: string;
  pref?: ExercisePref;
  onSetMenu: (setId: string) => void;
  currentSetId: string | null;
}) {
  const info = getExercise(ex.exerciseId);
  const mode = loadModeOf(ex.exerciseId);
  const { effortScale } = useWorkoutPrefs();
  const [showReason, setShowReason] = useState(false);
  const done = completedWorkingSets(ex).length;
  const working = ex.sets.filter((s) => s.type !== "warmup").length;
  let workingNo = 0;
  const otherNo = new Map<SetType, number>();
  const prevNumbered = ex.previous.filter((p) => !p.type || isNumberedSet(p.type));
  const target = ex.plan?.targetRir ?? null;
  const targetText = target === null ? "" : effortScale === "rpe" ? ` · RPE ${formatNumberDe(rirToRpe(target) as number)}` : ` · RIR ${formatNumberDe(target)}`;
  return (
    <section
      className={cn("rounded-card bg-surface", ex.skipped && "opacity-60", superset && "border-l-4 border-primary", !currentSetId && done === working && working > 0 && "opacity-80")}
      aria-label={info?.nameDe ?? ex.exerciseId}
    >
      <div className="flex items-start gap-3 px-4 pt-3">
        <ExerciseThumb exercise={info} className="mt-0.5" />
        <div className="min-w-0 flex-1">
          {superset ? <p className="text-[12px] font-semibold text-primary">Supersatz {superset}</p> : null}
          <h2 className="text-[17px] font-semibold leading-snug">
            <span className="mr-1.5 text-muted tabular">{index + 1}.</span>
            {info?.nameDe ?? ex.exerciseId}
          </h2>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[13px] text-muted tabular">
            <span>
              {ex.plan
                ? mode === "time"
                  ? `${countDe(ex.plan.sets, "Satz", "Sätze")} halten${targetText}`
                  : `${ex.plan.sets} × ${ex.plan.repMin}–${ex.plan.repMax}${targetText}`
                : "Zusätzliche Übung"}
              {` · Pause ${formatClock(restSecondsFor(ex, pref ? { [ex.exerciseId]: pref } : null))}${pref?.restSeconds != null ? " (eigene)" : ""}`}
            </span>
            <span className={cn("font-medium", working > 0 && done === working ? "text-primary" : "text-text")}>
              · {done}/{working} erledigt
            </span>
            {ex.skipped ? <span>· übersprungen</span> : null}
          </p>
          {mode === "assisted" ? (
            <p className="text-[13px] text-muted">kg = Unterstützung (Gegengewicht/Band): weniger ist schwerer.</p>
          ) : mode === "time" ? (
            <p className="text-[13px] text-muted">Trage die gehaltene Zeit in Sekunden ein; kg nur bei Zusatzgewicht.</p>
          ) : null}
          {pref?.note ? <p className="text-[13px] text-text"><span className="text-muted">Notiz: </span>{pref.note}</p> : null}
          {/* Die letzte Leistung steht je Satz in der Spalte „Vorher“; hier nur, was die Spalte nicht zeigt. */}
          {ex.previous.length > prevNumbered.length ? (
            <p className="text-[13px] text-muted tabular">Letztes Mal: {ex.previous.map((p) => describeSet(p, mode)).join(", ")}</p>
          ) : null}
          {ex.recommendation ? (
            <button
              type="button"
              onClick={() => setShowReason((v) => !v)}
              className="mt-1 inline-flex items-center gap-1 text-left text-[13px] text-primary"
              aria-expanded={showReason}
            >
              <Info className="h-3.5 w-3.5" /> Empfehlung vorbelegt
            </button>
          ) : null}
          {showReason && ex.recommendation ? <p className="mt-1 text-[13px] text-muted">{ex.recommendation.reason}</p> : null}
        </div>
        <button
          type="button"
          onClick={onMenu}
          aria-label={`Optionen für ${info?.nameDe ?? "Übung"}`}
          className="grid h-10 w-10 place-items-center rounded-full text-muted hover:bg-surface-2"
        >
          <MoreHorizontal className="h-5 w-5" />
        </button>
      </div>

      <div className="mt-2 px-2 pb-2">
        <div className={cn(SET_GRID, "px-2 pb-1 text-[11px] font-medium uppercase tracking-wide text-muted")}>
          <span>Satz</span>
          <span>Vorher</span>
          <span className="text-center" title={mode === "assisted" ? "Unterstützung in kg" : undefined}>
            {mode === "assisted" ? "Hilfe kg" : "kg"}
          </span>
          <span className="text-center">{mode === "time" ? "Sek." : "Wdh."}</span>
          <button
            type="button"
            onClick={() => setWorkoutPrefs({ effortScale: effortScale === "rir" ? "rpe" : "rir" })}
            className="-my-2 h-8 text-center uppercase underline decoration-dotted underline-offset-2"
            aria-label={`Anstrengung als ${effortScale === "rir" ? "RPE" : "RIR"} anzeigen`}
            title="RIR = Wiederholungen in Reserve, RPE = 10 − RIR"
          >
            {effortScale === "rir" ? "RIR" : "RPE"}
          </button>
          <span className="sr-only">Erledigt</span>
        </div>
        {ex.sets.map((s) => {
          const numbered = isNumberedSet(s.type);
          if (numbered) workingNo++;
          else otherNo.set(s.type, (otherNo.get(s.type) ?? 0) + 1);
          const label = numbered ? `${SET_TYPE_INFO[s.type].short}${workingNo}` : SET_TYPE_INFO[s.type].short;
          const prev = numbered ? (prevNumbered[workingNo - 1] ?? null) : null;
          return (
            <SetRow
              key={s.id}
              exId={ex.id}
              set={s}
              label={label}
              ordinal={numbered ? null : (otherNo.get(s.type) ?? null)}
              prev={prev ?? null}
              exerciseName={info?.nameDe ?? "Übung"}
              effortScale={effortScale}
              mode={mode}
              onTypeMenu={() => onSetMenu(s.id)}
              current={s.id === currentSetId}
              weightHint={!s.completedAt && mode === "load" ? implausibleWeight(s.weightKg, ex.previous) : null}
            />
          );
        })}
        <div className="mt-1 px-2">
          {/* Satz entfernen steht im Satzmenü (Satznummer antippen), damit hier nur die häufige Aktion bleibt. */}
          <button
            type="button"
            onClick={() => dispatch({ type: "addSet", exerciseId: ex.id })}
            className="inline-flex h-10 items-center gap-1 rounded-lg px-2 text-sm font-medium text-muted hover:bg-surface-2 hover:text-text"
          >
            <Plus className="h-4 w-4" /> Satz
          </button>
        </div>
      </div>
    </section>
  );
}

function SetRow({
  exId,
  set,
  label,
  ordinal,
  prev,
  exerciseName,
  effortScale,
  mode,
  onTypeMenu,
  weightHint,
  current,
}: {
  current: boolean;
  exId: string;
  set: WorkoutSet;
  label: string;
  /** Laufende Nummer für Aufwärm-/Drop-Sätze (eindeutige Bedienhilfen-Namen). */
  ordinal: number | null;
  prev: PreviousSet | null;
  exerciseName: string;
  effortScale: "rir" | "rpe";
  mode: LoadMode;
  onTypeMenu: () => void;
  weightHint: string | null;
}) {
  const done = set.completedAt !== null;
  // Ungültige Eingaben je Feld: werden am Feld gemeldet und sperren das Abhaken bis zur Korrektur.
  const [errors, setErrors] = useState<Partial<Record<SetInputField, string>>>({});
  const errorList = Object.values(errors).filter(Boolean) as string[];
  const reportError = (field: SetInputField) => (error: string | null) =>
    setErrors((cur) => (cur[field] === (error ?? undefined) ? cur : { ...cur, [field]: error ?? undefined }));
  const errorId = `set-error-${set.id}`;
  const canComplete = errorList.length === 0 && (mode === "time" ? (set.durationSeconds ?? 0) > 0 : (set.reps ?? 0) > 0);
  const typeName = SET_TYPE_INFO[set.type].name;
  const setName = isNumberedSet(set.type)
    ? `Satz ${label.replace(/^[A-Z]/, "")}${set.type === "working" ? "" : ` (${typeName})`}`
    : `${typeName}${ordinal ? ` ${ordinal}` : ""}`;
  // Nach dem Abhaken rückt der nächste Satz in die Bildschirmmitte, damit er über dem Pausentimer bedienbar bleibt.
  const rowRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!current || !scrollToNextSet) return;
    scrollToNextSet = false;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    rowRef.current?.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
  }, [current]);
  const cell = current ? "h-12 text-[18px] font-semibold" : "h-10";
  return (
    <>
    <div
      ref={rowRef}
      data-current={current || undefined}
      className={cn(
        SET_GRID,
        "rounded-xl px-2 transition-colors",
        current ? "my-1 bg-surface-2 py-2 ring-1 ring-primary/60" : "py-1",
        done && "bg-primary-soft",
      )}
    >
      <button
        type="button"
        onClick={onTypeMenu}
        className={cn(
          "rounded-lg text-center text-sm font-semibold tabular hover:bg-surface-2",
          current ? "h-12 text-primary" : "h-10",
          set.type === "warmup" && "text-muted",
          (set.type === "drop" || set.type === "top" || set.type === "backoff") && "text-warning",
        )}
        aria-label={`${exerciseName}, ${setName}: Satztyp ${typeName}, Satzoptionen öffnen`}
        title={`${typeName} – Satzoptionen: Typ ändern, wieder öffnen, entfernen`}
      >
        {label}
      </button>
      <span className={cn("break-all leading-tight tabular", current ? "text-[13px] text-text" : "text-[12px] text-muted sm:text-[13px]")} aria-label={prev ? `Vorher ${describeSet(prev, mode)}` : "Vorher keine Angabe"}>
        {prev ? describeSet(prev, mode) : "–"}
      </span>
      <NumberCell
        pending={!done && !current}
        className={cell}
        value={set.weightKg}
        decimal
        field="weightKg"
        error={errors.weightKg ?? null}
        onError={reportError("weightKg")}
        describedBy={errorId}
        label={`${exerciseName}, ${setName}: ${mode === "assisted" ? "Unterstützung in kg" : mode === "time" ? "Zusatzgewicht in kg (optional)" : "Gewicht in kg"}`}
        placeholder={prev?.weightKg ? formatDecimalDe(prev.weightKg) : "kg"}
        onCommit={(v) =>
          dispatch({
            type: "updateSet",
            exerciseId: exId,
            setId: set.id,
            patch: { weightKg: v },
          })
        }
      />
      {mode === "time" ? (
        <NumberCell
          pending={!done && !current}
        className={cell}
          value={set.durationSeconds ?? null}
          field="durationSeconds"
          error={errors.durationSeconds ?? null}
          onError={reportError("durationSeconds")}
          describedBy={errorId}
          label={`${exerciseName}, ${setName}: Dauer in Sekunden`}
          placeholder={prev?.durationSeconds ? String(prev.durationSeconds) : "s"}
          onCommit={(v) =>
            dispatch({
              type: "updateSet",
              exerciseId: exId,
              setId: set.id,
              patch: { durationSeconds: v },
            })
          }
        />
      ) : (
        <NumberCell
          pending={!done && !current}
        className={cell}
          value={set.reps}
          field="reps"
          error={errors.reps ?? null}
          onError={reportError("reps")}
          describedBy={errorId}
          label={`${exerciseName}, ${setName}: Wiederholungen`}
          placeholder={prev ? String(prev.reps) : "–"}
          onCommit={(v) =>
            dispatch({
              type: "updateSet",
              exerciseId: exId,
              setId: set.id,
              patch: { reps: v },
            })
          }
        />
      )}
      <NumberCell
        pending={!done && !current}
        className={cell}
        value={effortScale === "rpe" ? rirToRpe(set.rir) : set.rir}
        decimal
        field={effortScale === "rpe" ? "rpe" : "rir"}
        error={errors.rir ?? null}
        onError={reportError("rir")}
        describedBy={errorId}
        label={`${exerciseName}, ${setName}: ${effortScale === "rpe" ? "RPE, Anstrengung 1 bis 10" : "Wiederholungen in Reserve"} (optional)`}
        placeholder="–"
        onCommit={(v) =>
          dispatch({
            type: "updateSet",
            exerciseId: exId,
            setId: set.id,
            patch: { rir: effortScale === "rpe" ? rpeToRir(v) : v },
          })
        }
      />
      <button
        type="button"
        onClick={() => {
          // Der Haken hakt nur ab (Doppelklick bleibt erledigt). Wiedereröffnen ist eine eigene
          // Aktion im Satzmenü; ein späterer Tipp auf einen erledigten Haken öffnet dieses Menü.
          if (done) {
            if (Date.now() - Date.parse(set.completedAt!) > REOPEN_GUARD_MS) onTypeMenu();
            return;
          }
          primeAudio();
          // Sofortige Rückmeldung: kurze Vibration beim Abschließen (wo unterstützt)
          if ("vibrate" in navigator) navigator.vibrate?.(15);
          scrollToNextSet = true;
          dispatch({ type: "completeSet", exerciseId: exId, setId: set.id });
        }}
        disabled={!done && !canComplete}
        aria-pressed={done}
        aria-label={`${exerciseName}, ${setName} ${done ? "abgehakt" : "erledigt"}`}
        aria-describedby={errorList.length ? errorId : undefined}
        title={!done && errorList.length ? "Erst die markierte Eingabe korrigieren" : undefined}
        className={cn(
          "grid place-items-center rounded-xl border-2 disabled:opacity-40",
          current ? "h-12 w-12 justify-self-end" : "h-10 w-10",
          done
            ? "animate-pop border-primary bg-primary text-on-primary"
            : current
              ? "border-primary bg-transparent text-primary hover:bg-primary-soft"
              : "border-border bg-surface-2 text-muted hover:text-text",
        )}
      >
        <Check className="h-5 w-5" strokeWidth={2.6} />
      </button>
    </div>
    {errorList.length ? (
      <p id={errorId} className="px-2 pb-1 text-[12px] font-medium text-danger" role="alert">
        {errorList.join(" ")} {done ? "" : "Satz erst nach Korrektur abhakbar."}
      </p>
    ) : null}
    {weightHint && !errors.weightKg ? <p className="px-2 pb-1 text-right text-[12px] text-warning" role="status">{weightHint}</p> : null}
    </>
  );
}

/** Wird beim Abhaken gesetzt; der danach aktuelle Satz scrollt einmal in die Mitte. */
let scrollToNextSet = false;

/** Kurz nach dem Abhaken bleibt ein weiterer Tipp auf den Haken wirkungslos (Doppelklick). */
const REOPEN_GUARD_MS = 1500;

/** Spalten der Satzzeile: Satz · Vorher · kg · Wdh. · RIR · Haken (auch auf kleinen Handys mit Vorher-Spalte). */
const SET_GRID =
  "grid grid-cols-[1.75rem_minmax(0,0.9fr)_minmax(0,1fr)_minmax(0,0.8fr)_2.5rem_3rem] sm:grid-cols-[2rem_minmax(0,1fr)_5.5rem_4.5rem_3.25rem_3rem] items-center gap-1 sm:gap-1.5";

/** Satztyp wählen oder diesen Satz entfernen (statt Durchtippen durch alle Typen). */
function SetTypeSheet({ workout, target, onClose }: { workout: Workout; target: { exId: string; setId: string } | null; onClose: () => void }) {
  const ex = target ? workout.exercises.find((e) => e.id === target.exId) : undefined;
  const set = ex?.sets.find((s) => s.id === target?.setId);
  return (
    <Sheet open={Boolean(set)} onClose={onClose} title={set?.completedAt ? "Satz abgehakt" : "Satzoptionen"}>
      {ex && set ? (
        <div className="space-y-2">
          {set.completedAt ? (
            <Button
              variant="secondary"
              className="w-full"
              onClick={() => {
                dispatch({ type: "reopenSet", exerciseId: ex.id, setId: set.id });
                onClose();
              }}
            >
              <Undo2 className="h-4 w-4" /> Satz wieder öffnen
            </Button>
          ) : null}
          {SET_TYPES.map((t: SetType) => (
            <button
              key={t}
              type="button"
              aria-pressed={set.type === t}
              aria-label={`${SET_TYPE_INFO[t].name}: ${SET_TYPE_INFO[t].hint}`}
              onClick={() => {
                if (t !== set.type) dispatch({ type: "updateSet", exerciseId: ex.id, setId: set.id, patch: { type: t } });
                onClose();
              }}
              className={cn(
                "flex w-full items-start gap-3 rounded-xl border px-3 py-2.5 text-left",
                set.type === t ? "border-primary bg-primary-soft" : "border-border bg-surface-2",
              )}
            >
              <span className="mt-0.5 w-6 text-center font-semibold tabular">{SET_TYPE_INFO[t].short || "1"}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-medium">{SET_TYPE_INFO[t].name}</span>
                <span className="block text-[13px] text-muted">{SET_TYPE_INFO[t].hint}</span>
              </span>
            </button>
          ))}
          <Button
            variant="ghost"
            onClick={() => {
              dispatch({ type: "removeSet", exerciseId: ex.id, setId: set.id });
              onClose();
            }}
          >
            <Trash2 className="h-4 w-4" /> Diesen Satz entfernen
          </Button>
        </div>
      ) : null}
    </Sheet>
  );
}

/**
 * Zahlenfeld mit deutschem Komma. Gültige Eingaben werden sofort übernommen. Ungültige Eingaben
 * (negativ, außerhalb des Bereichs, Bruchteile bei ganzen Zahlen) bleiben sichtbar stehen, werden
 * am Feld markiert und als „keine Angabe“ gespeichert – kein stilles Runden, Begrenzen oder
 * Zurückfallen auf den vorherigen Wert.
 */
function NumberCell({
  value,
  onCommit,
  label,
  placeholder,
  decimal,
  pending,
  className,
  field,
  error,
  onError,
  describedBy,
}: {
  className?: string;
  value: number | null;
  onCommit: (v: number | null) => void;
  label: string;
  placeholder: string;
  decimal?: boolean;
  /** Satz noch nicht abgehakt: Vorbelegung gedämpft zeigen, damit klar ist, was schon bestätigt ist. */
  pending?: boolean;
  field: SetInputField;
  error: string | null;
  onError: (error: string | null) => void;
  describedBy: string;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const format = (v: number) => (decimal ? formatDecimalDe(v) : formatNumberDe(v));
  const shown = editing ?? (value === null ? "" : format(value));
  return (
    <input
      value={shown}
      inputMode={decimal ? "decimal" : "numeric"}
      enterKeyHint="next"
      aria-label={label}
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? describedBy : undefined}
      placeholder={placeholder}
      onFocus={(e) => {
        // Eine markierte Fehleingabe bleibt zum Korrigieren stehen.
        if (!error) setEditing(value === null ? "" : format(value).replace(/\./g, ""));
        requestAnimationFrame(() => e.target.select());
      }}
      onChange={(e) => {
        setEditing(e.target.value);
        const check = checkSetInput(field, e.target.value);
        if (check.ok) {
          onError(null);
          if (check.value !== value) onCommit(check.value);
        } else {
          onError(check.error);
          if (value !== null) onCommit(null);
        }
      }}
      onBlur={() => {
        if (!error) setEditing(null);
      }}
      className={cn(
        "h-10 w-full min-w-0 rounded-lg border border-border bg-bg px-1 text-center text-[16px] font-medium tabular placeholder:font-normal placeholder:text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30",
        pending && "text-muted focus:text-text",
        className,
        error && "border-danger text-danger focus:border-danger focus:ring-danger/30",
      )}
    />
  );
}

function ExerciseMenu({
  ex,
  isFirst,
  isLast,
  inSuperset,
  pref,
  onReplace,
  onClose,
}: {
  ex: WorkoutExercise;
  isFirst: boolean;
  isLast: boolean;
  inSuperset: boolean;
  pref: ExercisePref | null;
  onReplace: () => void;
  onClose: () => void;
}) {
  const info = getExercise(ex.exerciseId);
  const hasDone = completedWorkingSets(ex).length > 0;
  const item = "flex w-full items-center gap-3 rounded-lg px-2 py-3 text-left text-[15px] hover:bg-surface-2 disabled:opacity-40";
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
      <button
        type="button"
        className={item}
        onClick={act(() =>
          dispatch({
            type: "skipExercise",
            exerciseId: ex.id,
            skipped: !ex.skipped,
          }),
        )}
      >
        <SkipForward className="h-5 w-5 text-muted" /> {ex.skipped ? "Wieder aufnehmen" : "Überspringen"}
      </button>
      <button type="button" className={item} disabled={isFirst} onClick={act(() => dispatch({ type: "moveExercise", exerciseId: ex.id, direction: -1 }))}>
        <ArrowUp className="h-5 w-5 text-muted" /> Nach oben
      </button>
      <button type="button" className={item} disabled={isLast} onClick={act(() => dispatch({ type: "moveExercise", exerciseId: ex.id, direction: 1 }))}>
        <ArrowDown className="h-5 w-5 text-muted" /> Nach unten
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
          onBlur={(e) =>
            e.target.value !== ex.notes &&
            dispatch({
              type: "setExerciseNotes",
              exerciseId: ex.id,
              notes: e.target.value,
            })
          }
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
        <select
          value={rest}
          onChange={(e) => setRest(e.target.value)}
          aria-label="Standardpause"
          className="h-11 w-full rounded-xl border border-border bg-surface-2 px-3 text-[16px] focus:border-primary focus:outline-none"
        >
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
          <select
            value={inc}
            onChange={(e) => setInc(e.target.value)}
            aria-label="Kleinste Gewichtsstufe"
            className="h-11 w-full rounded-xl border border-border bg-surface-2 px-3 text-[16px] focus:border-primary focus:outline-none"
          >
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
          className="h-11 w-full rounded-xl border border-border bg-surface-2 px-3 text-[16px] focus:border-primary focus:outline-none"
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

function RestTimer({ restEndsAt, pausedSeconds, now }: { restEndsAt: string | null; pausedSeconds: number | null; now: number }) {
  const { restSound } = useWorkoutPrefs();
  const paused = pausedSeconds !== null;
  const remaining = paused ? pausedSeconds : restEndsAt ? (Date.parse(restEndsAt) - now) / 1000 : null;
  const signalled = useRef<string | null>(null);
  useEffect(() => {
    if (paused || !restEndsAt || remaining === null) return;
    if (remaining <= 0 && signalled.current !== restEndsAt) {
      signalled.current = restEndsAt;
      if ("vibrate" in navigator) navigator.vibrate?.([200, 100, 200]);
      if (restSound) beep();
    }
    // Nach einer Minute Überziehung schließt sich die Anzeige von selbst.
    if (remaining <= -60) dispatch({ type: "stopRest" });
  }, [remaining, restEndsAt, paused, restSound]);
  // Gesamtdauer für den Fortschrittsbalken: größter Restwert, seit der Timer erschienen ist (+15 s eingeschlossen).
  const [total, setTotal] = useState(0);
  if (remaining === null ? total !== 0 : remaining > total) setTotal(remaining === null ? 0 : remaining);
  if (remaining === null) return null;
  const over = remaining <= 0;
  const pct = over ? 100 : Math.min(100, Math.max(0, 100 - (remaining / Math.max(total, remaining, 1)) * 100));
  return (
    <div
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/95 px-4 pb-[calc(env(safe-area-inset-bottom)+10px)] pt-2.5 backdrop-blur"
      role="timer"
      aria-live="off"
    >
      <div className="absolute inset-x-0 top-0 h-[3px] bg-surface-2" aria-hidden>
        <div className={cn("h-full transition-[width] duration-1000 ease-linear", over ? "bg-primary" : "bg-primary/70")} style={{ width: `${pct}%` }} />
      </div>
      <div className="mx-auto flex max-w-2xl flex-col gap-2 sm:flex-row sm:items-center">
        <div className="flex items-center gap-1 sm:flex-1">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{paused ? "Pause angehalten" : over ? "Pause vorbei" : "Pause"}</p>
            <p data-testid="rest-time" className={cn("text-[30px] font-bold leading-none tracking-tight tabular", over && "text-primary", paused && "text-muted")}>
              {over ? `+${formatClock(-remaining)}` : formatClock(Math.max(0, remaining))}
            </p>
          </div>
          {over ? null : (
            <button
              type="button"
              onClick={() => dispatch({ type: paused ? "resumeRest" : "pauseRest" })}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-text"
              aria-label={paused ? "Pause fortsetzen" : "Pause anhalten"}
            >
              {paused ? <Play className="h-5 w-5" /> : <Pause className="h-5 w-5" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              primeAudio();
              setWorkoutPrefs({ restSound: !restSound });
            }}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-text"
            aria-label={restSound ? "Signalton aus" : "Signalton an"}
            aria-pressed={restSound}
          >
            {restSound ? <Bell className="h-5 w-5" /> : <BellOff className="h-5 w-5" />}
          </button>
        </div>
        <div className="grid grid-cols-[1fr_1fr_1.6fr] gap-2 sm:flex">
          {over ? null : (
            <>
              <Button size="sm" variant="secondary" onClick={() => dispatch({ type: "adjustRest", seconds: -15 })} aria-label="Pause 15 Sekunden kürzer" className="tabular">
                −15 s
              </Button>
              <Button size="sm" variant="secondary" onClick={() => dispatch({ type: "adjustRest", seconds: 15 })} aria-label="Pause 15 Sekunden länger" className="tabular">
                +15 s
              </Button>
            </>
          )}
          <Button size="sm" variant={over ? "primary" : "secondary"} onClick={() => dispatch({ type: "stopRest" })} className={over ? "col-span-3" : undefined}>
            {over ? "Weiter" : "Überspringen"}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Verhindert, dass der Bildschirm während des Trainings ausgeht (sofern unterstützt). */
function useWakeLock() {
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & {
      wakeLock?: {
        request: (t: "screen") => Promise<{ release: () => Promise<void> }>;
      };
    };
    const request = () =>
      nav.wakeLock
        ?.request("screen")
        .then((l) => (lock = l))
        .catch(() => {});
    void request();
    const onVis = () => document.visibilityState === "visible" && void request();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      void lock?.release().catch(() => {});
    };
  }, []);
}

/**
 * Zusammenfassung, solange die Auswertung vom Server noch aussteht. Das Training ist lokal
 * gesichert; ein Warnhinweis erscheint nur bei einem tatsächlichen Problem (offline,
 * Anmeldung abgelaufen, Server lehnt ab). Sobald der Server ausgewertet hat, geht es
 * automatisch zur Auswertung im Verlauf.
 */
function LocalSummary({ workout }: { workout: Workout }) {
  const router = useRouter();
  const { sync, finalized } = useWorkoutStore();
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const status = workoutStatus(workout, plannedFromWorkout(workout));
  const totals = workoutTotals(workout);
  const done = finalized.includes(workout.id);
  useEffect(() => {
    if (done) router.replace(`/training/history/${workout.id}?done=1`);
  }, [done, router, workout.id]);
  const problem =
    !online
      ? "Offline – das Training ist auf diesem Gerät gesichert und wird übertragen, sobald du wieder online bist."
      : sync === "auth"
        ? "Bitte melde dich erneut an. Das Training bleibt auf diesem Gerät gesichert."
        : sync === "wrong_user"
          ? "Ein anderes Konto ist angemeldet. Das Training bleibt auf diesem Gerät gesichert."
          : sync === "error"
            ? "Die Übertragung ist fehlgeschlagen und wird automatisch wiederholt. Das Training ist auf diesem Gerät gesichert."
            : null;
  return (
    <div className="mx-auto max-w-md space-y-4 px-5 pt-[calc(env(safe-area-inset-top)+24px)]">
      <h1 className="text-2xl font-semibold">Training gespeichert</h1>
      {problem ? (
        <Notice tone="warning">{problem}</Notice>
      ) : (
        <p className="flex items-center gap-2 text-[15px] text-muted" role="status" aria-live="polite">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          Gespeichert · wird synchronisiert
        </p>
      )}
      <div className="rounded-card bg-surface p-4">
        <p className="text-lg font-semibold">{workout.name}</p>
        <p className="text-sm text-muted">{status.label}</p>
        <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
          <Stat label="Sätze" value={String(totals.workingSets)} />
          <Stat label="Volumen" value={`${formatNumberDe(totals.volumeKg)} kg`} />
          <Stat label="Dauer" value={totals.durationMinutes !== null ? `${totals.durationMinutes} min` : "–"} />
        </dl>
        <p className="mt-3 text-[13px] text-muted">Rekorde und Empfehlungen erscheinen, sobald die Auswertung fertig ist.</p>
      </div>
      <ButtonLink href="/today">Zu Heute</ButtonLink>
    </div>
  );
}

function subscribeOnline(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-surface-2 p-2">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="text-base font-semibold tabular">{value}</dd>
    </div>
  );
}

/**
 * Kein Training auf diesem Gerät, aber eins auf dem Server (anderes Gerät, gelöschter Speicher, App neu installiert):
 * „Hier fortsetzen“ direkt anbieten. Die Seite selbst bleibt ohne Nutzerdaten (Offline-Cache), daher Abruf im Browser.
 */
function RemoteOpenSessions() {
  const [open, setOpen] = useState<OpenSession[]>([]);
  useEffect(() => {
    if (!navigator.onLine) return;
    let alive = true;
    openSessionsForResume().then((s) => alive && setOpen(s)).catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return open.length ? <ActiveWorkoutBanner open={open} /> : null;
}
