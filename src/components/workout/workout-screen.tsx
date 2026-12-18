"use client";

import { Check, ChevronDown, ChevronLeft, ChevronRight, Loader2, Play, Plus, Settings2, Timer } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import { formatNumberDe } from "@/lib/dates";
import { getExercise } from "@/lib/domain/exercises/catalog";
import { useCustomExercises } from "@/lib/workout/custom-exercises";
import {
  activeSeconds,
  currentSet,
  exerciseState,
  nextExerciseAfter,
  openWorkingSets,
  plannedFromWorkout,
  restSecondsFor,
  supersetLabels,
  workoutProgress,
  workoutStatus,
  workoutTotals,
  type ExerciseState,
  type Workout,
} from "@/lib/domain/workout/session";
import { acceptRemote, dismissConflict, dispatch, dropLocal, finishWorkout, getSnapshot, keepLocal, saveEdit, type WorkoutConflict } from "@/lib/workout/store";
import { discardWorkout, getLastPerformance, loadWorkoutForResume, openSessionsForResume } from "@/server/workout-actions";
import type { OpenSession } from "@/server/workout-queries";
import { ActiveWorkoutBanner } from "./start-button";
import { ExercisePicker } from "./exercise-picker";
import { RestTimer } from "./rest-timer";
import { SyncIndicator } from "./sync-indicator";
import { formatClock, useNow, useWorkoutStore } from "./use-workout";
import { ExerciseView, SetTypeSheet } from "./workout-exercise";
import { ExerciseMenu, ReorderSheet, SettingsSheet } from "./workout-menus";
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
        <p className="text-[15px] text-muted">Starte ein Training über „Training“.</p>
        <ButtonLink href="/training">Zum Training</ButtonLink>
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

type FinishMode = "finish" | "abort";

/**
 * Laufendes Training: oben Kopfzeile mit Dauer, Fortschritt und Übungsleiste, darunter genau eine
 * Übung im Fokus. Unten (mit dem Daumen erreichbar) Übungswechsel bzw. der Pausentimer.
 */
function ActiveWorkout({ workout: w, onFinished }: { workout: Workout; onFinished: (w: Workout) => void }) {
  // Eigene Übungen: Namen aktualisieren, sobald der lokale Speicher bzw. die Datenbank sie geliefert hat.
  useCustomExercises();
  const router = useRouter();
  const now = useNow(true);
  const elapsed = activeSeconds(w, new Date(now).toISOString()) ?? 0;
  const [picker, setPicker] = useState<{ mode: "add" } | { mode: "replace"; exerciseId: string; current: string } | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [setMenu, setSetMenu] = useState<{ exId: string; setId: string } | null>(null);
  const [finishMode, setFinishMode] = useState<FinishMode | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [reorderOpen, setReorderOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [finishError, setFinishError] = useState<string | null>(null);
  // Laufendes Training: die Übung mit dem nächsten offenen Satz. Korrektur: von vorn, dort sitzen meist die Tippfehler.
  // Nach Neuladen oder App-Wechsel: zuletzt angesehene Übung dieses Trainings (lokal gemerkt).
  const [selectedId, setSelectedId] = useState<string | null>(
    () => (w.editOf ? null : (rememberedPosition(w) ?? currentSet(w)?.exId)) ?? w.exercises[0]?.id ?? null,
  );
  const [toast, setToast] = useState<{ exId: string; setId: string; label: string; key: number } | null>(null);
  const advance = useRef<ReturnType<typeof setTimeout> | null>(null);
  useWakeLock();

  useEffect(() => {
    if (!toast) return;
    // Lange genug sichtbar, um nach dem Abhaken in Ruhe „Rückgängig“ zu tippen (danach: Satzoptionen).
    const t = setTimeout(() => setToast(null), 8000);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => () => void (advance.current && clearTimeout(advance.current)), []);

  const isEdit = Boolean(w.editOf);
  const totals = workoutTotals(w, new Date(now).toISOString());
  const progress = workoutProgress(w);
  const open = openWorkingSets(w);
  const anyDone = totals.workingSets > 0;
  const allDone = anyDone && open === 0;
  // Vorschau des Ergebnisses beim Beenden: dieselbe Statuslogik wie die Auswertung auf dem Server.
  const preview = w.isSpontaneous ? null : workoutStatus({ ...w, finishedAt: w.startedAt, abortedByUser: false }, plannedFromWorkout(w));
  const labels = supersetLabels(w);
  const current = currentSet(w);
  // Gewählte Übung; wurde sie entfernt, gilt die Übung mit dem aktuellen Satz.
  const selected = w.exercises.find((e) => e.id === selectedId) ?? w.exercises.find((e) => e.id === current?.exId) ?? w.exercises[0] ?? null;
  const selIndex = selected ? w.exercises.indexOf(selected) : -1;
  const nextEx = selIndex >= 0 ? w.exercises[selIndex + 1] : undefined;
  const prevEx = selIndex > 0 ? w.exercises[selIndex - 1] : undefined;
  const resting = w.restEndsAt !== null || w.restPausedSeconds != null;
  // „Übung hinzufügen“ steht nur einmal sichtbar: unten im Dock, wenn dort Platz ist, sonst am Ende der Übungsleiste.
  const dockShowsAdd = !(resting && !isEdit) && !(allDone && !isEdit) && !nextEx;

  const select = (id: string) => {
    if (advance.current) clearTimeout(advance.current);
    setSelectedId(id);
    window.scrollTo({ top: 0 });
  };
  useEffect(() => {
    if (!isEdit && selectedId) rememberPosition(w.id, selectedId);
  }, [isEdit, selectedId, w.id]);

  function onCompleted(exId: string, setId: string, label: string) {
    setToast({ exId, setId, label, key: Date.now() });
    const latest = getSnapshot().active;
    if (!latest) return;
    // Übung fertig (bzw. Supersatz-Runde): nach kurzer Rückmeldung zur nächsten Übung mit offenen Sätzen.
    const next = nextExerciseAfter(latest, exId);
    if (advance.current) clearTimeout(advance.current);
    if (next && next !== exId) advance.current = setTimeout(() => select(next), 700);
  }

  function undo() {
    if (!toast) return;
    if (advance.current) clearTimeout(advance.current);
    dispatch({ type: "reopenSet", exerciseId: toast.exId, setId: toast.setId });
    dispatch({ type: "stopRest" });
    setSelectedId(toast.exId);
    setToast(null);
  }

  const [adding, setAdding] = useState(false);
  async function pick(exerciseId: string) {
    if (adding) return;
    setAdding(true);
    const target = picker;
    setPicker(null);
    let bg: Awaited<ReturnType<typeof getLastPerformance>> = { previous: [], previousDate: null, history: [], bestE1rm: null };
    try {
      bg = await getLastPerformance(exerciseId);
    } catch {
      /* offline: ohne Vorbelegung */
    }
    setAdding(false);
    if (target?.mode === "replace") dispatch({ type: "replaceExercise", exerciseId: target.exerciseId, newExerciseId: exerciseId, ...bg });
    else {
      dispatch({ type: "addExercise", newExerciseId: exerciseId, ...bg });
      const added = getSnapshot().active?.exercises.at(-1);
      if (added) select(added.id);
    }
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
    setFinishError(null);
    try {
      if (kind === "discard") {
        const id = w.id;
        const res = await discardWorkout(id).catch(() => ({ ok: false }));
        if (!res.ok) {
          setFinishError("Verwerfen ist nur online möglich. Bitte versuche es mit Verbindung erneut.");
          return;
        }
        dropLocal(id);
        router.push("/training");
        return;
      }
      const snapshot = { ...w };
      const { id, finalized } = await finishWorkout({ aborted: kind === "abort" });
      if (finalized) router.push(`/training/history/${id}?done=1`);
      else onFinished({ ...snapshot, finishedAt: new Date().toISOString(), abortedByUser: kind === "abort" });
      setFinishMode(null);
    } finally {
      setBusy(false);
    }
  }

  const menuExercise = w.exercises.find((e) => e.id === menuFor) ?? null;
  const closeFinish = () => {
    if (busy) return;
    setFinishMode(null);
    setConfirmDiscard(false);
  };

  return (
    <div className="workout-root mx-auto min-h-dvh max-w-2xl pb-44">
      <header className="sticky top-0 z-30 border-b border-border bg-bg/95 pt-[calc(env(safe-area-inset-top)+6px)] backdrop-blur">
        <div className="flex items-center gap-1 px-2 pb-2">
          <Link
            href={isEdit ? `/training/history/${w.id}` : "/training"}
            aria-label={isEdit ? "Zurück zum Training" : "Training minimieren"}
            title={isEdit ? undefined : "Minimieren – das Training läuft weiter"}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2"
          >
            {isEdit ? <ChevronLeft className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[16px] font-semibold leading-tight">{w.name}</h1>
            {/* Normalzustände passen in eine Zeile (Speichern nur als Symbol), damit die Kopfzeile nicht springt; Warnungen dürfen umbrechen. */}
            <p className="flex flex-wrap items-center gap-x-1.5 text-[12px] text-muted tabular [&>span]:whitespace-nowrap">
              {isEdit ? <span className="font-medium text-warning">Korrektur</span> : <span aria-label="Trainingsdauer">{formatClock(elapsed)}</span>}
              <span aria-hidden>·</span>
              <span aria-label={`${progress.done} von ${progress.total} Arbeitssätzen erledigt`}>
                {progress.done}/{progress.total} Sätze
              </span>
              {isEdit ? null : (
                <>
                  <span aria-hidden>·</span>
                  {adding ? <span role="status">Lade Vorleistung …</span> : <SyncIndicator compact />}
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Trainingseinstellungen"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-text"
          >
            <Settings2 className="h-5 w-5" />
          </button>
          {/* Grün nur, wenn Beenden wirklich die nächste Aktion ist; sonst gehört der Fokus dem aktuellen Satz. */}
          <Button size="sm" variant={isEdit || allDone ? "primary" : "secondary"} disabled={adding} onClick={() => setFinishMode("finish")}>
            {isEdit ? "Speichern" : "Beenden"}
          </Button>
        </div>
        <div className="h-[3px] bg-surface-2" aria-hidden>
          <div
            className="h-full bg-primary transition-[width] duration-300"
            style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }}
          />
        </div>
        {w.exercises.length > 0 ? (
          <ExerciseNav
            workout={w}
            selectedId={selected?.id ?? null}
            labels={labels}
            onSelect={select}
            onAdd={dockShowsAdd ? null : () => setPicker({ mode: "add" })}
            adding={adding}
          />
        ) : null}
      </header>

      {w.pausedAt && !isEdit && !finishMode ? (
        <div role="dialog" aria-modal="true" aria-labelledby="paused-title" className="fixed inset-0 z-50 grid place-items-center bg-bg/95 px-6 backdrop-blur">
          <div className="w-full max-w-sm text-center">
            <p id="paused-title" className="text-[22px] font-semibold">
              Training pausiert
            </p>
            <p className="mt-2 text-sm text-muted">
              Trainingsdauer bleibt bei <span className="tabular font-medium text-text">{formatClock(elapsed)}</span> stehen. Die Pausenzeit zählt nicht zur
              Dauer.
            </p>
            <p className="mt-1 text-[13px] text-muted tabular">Pausiert seit {formatClock(Math.max(0, (now - Date.parse(w.pausedAt)) / 1000))}</p>
            <Button size="lg" className="mt-6 w-full" onClick={() => dispatch({ type: "resumeWorkout" })}>
              <Play className="h-4 w-4" /> Fortsetzen
            </Button>
            <Button variant="ghost" className="mt-2 w-full" onClick={() => setFinishMode("finish")}>
              Training beenden
            </Button>
          </div>
        </div>
      ) : null}

      {adding ? (
        <div className="px-3 pt-3">
          <Notice>Übung wird geladen …</Notice>
        </div>
      ) : null}
      {selected ? (
        <ExerciseView
          key={selected.id}
          ex={selected}
          index={selIndex}
          total={w.exercises.length}
          onMenu={() => setMenuFor(selected.id)}
          superset={labels.get(selected.id)}
          pref={w.context?.exercisePrefs?.[selected.exerciseId]}
          onSetMenu={(setId) => setSetMenu({ exId: selected.id, setId })}
          currentSetId={current?.exId === selected.id ? current.setId : null}
          onCompleted={onCompleted}
          isEdit={isEdit}
        />
      ) : (
        <div className="px-4 pt-6">
          <Notice>Füge deine erste Übung hinzu – unten über „Übung hinzufügen“.</Notice>
        </div>
      )}

      {/* Untere Leiste: mit dem Daumen erreichbar. Während der Satzpause zeigt sie den Timer. */}
      <div className="fixed inset-x-0 bottom-0 z-40">
        {toast ? (
          <div
            key={toast.key}
            className="animate-toast mx-auto mb-2 flex w-[min(92vw,26rem)] items-center gap-3 rounded-xl bg-text px-4 py-2.5 text-[14px] text-bg shadow-lg"
            role="status"
          >
            <Check className="h-4 w-4 shrink-0" aria-hidden />
            <span className="min-w-0 flex-1 truncate">{toast.label} erledigt</span>
            <button type="button" onClick={undo} className="-my-1 h-9 shrink-0 rounded-lg px-2 font-semibold underline underline-offset-2">
              Rückgängig
            </button>
          </div>
        ) : null}
        <div className="pb-[env(safe-area-inset-bottom)]">
          {resting && !isEdit ? (
            <RestTimer restEndsAt={w.restEndsAt} pausedSeconds={w.restPausedSeconds ?? null} totalSeconds={w.restTotalSeconds ?? null} now={now} />
          ) : selected ? (
            <div className="border-t border-border bg-surface/95 px-3 py-2 backdrop-blur">
              <div className="mx-auto flex max-w-2xl items-center gap-2">
                <button
                  type="button"
                  disabled={!prevEx}
                  onClick={() => prevEx && select(prevEx.id)}
                  aria-label="Vorherige Übung"
                  className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-surface-2 text-muted hover:text-text disabled:opacity-30"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                {allDone && !isEdit ? (
                  <Button size="lg" className="h-12 flex-1" onClick={() => setFinishMode("finish")}>
                    <Check className="h-5 w-5" /> Abschließen
                  </Button>
                ) : nextEx ? (
                  <button
                    type="button"
                    onClick={() => select(nextEx.id)}
                    className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-xl bg-surface-2 px-3 text-left hover:bg-border"
                    aria-label={`Nächste Übung: ${getExercise(nextEx.exerciseId)?.nameDe ?? "Übung"}`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-[11px] font-medium uppercase tracking-wide text-muted">Nächste Übung</span>
                      <span className="block truncate text-[14px] font-semibold">{getExercise(nextEx.exerciseId)?.nameDe ?? nextEx.exerciseId}</span>
                    </span>
                    <ChevronRight className="h-5 w-5 shrink-0 text-muted" aria-hidden />
                  </button>
                ) : (
                  <Button variant="secondary" className="h-12 flex-1" disabled={adding} onClick={() => setPicker({ mode: "add" })}>
                    <Plus className="h-4 w-4" /> Übung hinzufügen
                  </Button>
                )}
                {isEdit ? null : (
                  <button
                    type="button"
                    onClick={() => dispatch({ type: "startRest", seconds: restSecondsFor(selected, w.context?.exercisePrefs) })}
                    aria-label="Satzpause starten"
                    title="Satzpause von Hand starten"
                    className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-surface-2 text-muted hover:text-text"
                  >
                    <Timer className="h-5 w-5" />
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="border-t border-border bg-surface/95 px-3 py-2 backdrop-blur">
              <Button size="lg" className="mx-auto flex h-12 w-full max-w-2xl" disabled={adding} onClick={() => setPicker({ mode: "add" })}>
                <Plus className="h-5 w-5" /> Übung hinzufügen
              </Button>
            </div>
          )}
        </div>
      </div>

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
            isLast={w.exercises.at(-1)?.id === menuExercise.id}
            inSuperset={Boolean(menuExercise.supersetGroup)}
            pref={w.context?.exercisePrefs?.[menuExercise.exerciseId] ?? null}
            onReplace={() => {
              setMenuFor(null);
              setPicker({ mode: "replace", exerciseId: menuExercise.id, current: menuExercise.exerciseId });
            }}
            onReorder={() => {
              setMenuFor(null);
              setReorderOpen(true);
            }}
            onClose={() => setMenuFor(null)}
          />
        ) : null}
      </Sheet>

      <ReorderSheet open={reorderOpen} onClose={() => setReorderOpen(false)} workout={w} />
      <SetTypeSheet workout={w} target={setMenu} onClose={() => setSetMenu(null)} />
      <SettingsSheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        workout={w}
        now={now}
        onFinish={() => {
          setSettingsOpen(false);
          setFinishMode("finish");
        }}
        onAbort={() => {
          setSettingsOpen(false);
          setFinishMode("abort");
        }}
      />

      <Sheet
        open={finishMode !== null}
        onClose={closeFinish}
        title={isEdit ? "Korrektur speichern" : finishMode === "abort" ? "Training abbrechen" : "Training beenden"}
      >
        {isEdit ? (
          <div className="space-y-3">
            {finishError ? <Notice tone="danger">{finishError}</Notice> : null}
            <p className="text-[15px]">Status, Rekorde und Empfehlungen werden mit den korrigierten Werten neu berechnet.</p>
            <Button size="lg" disabled={busy} onClick={saveCorrection}>
              {busy ? "Wird gespeichert …" : "Änderungen speichern"}
            </Button>
            <Button size="lg" variant="secondary" disabled={busy} onClick={() => setFinishMode(null)}>
              Weiter bearbeiten
            </Button>
            <Button size="lg" variant="ghost" disabled={busy} onClick={discardCorrection}>
              Korrektur verwerfen
            </Button>
          </div>
        ) : finishMode === "abort" ? (
          <div className="space-y-3">
            {finishError ? <Notice tone="danger">{finishError}</Notice> : null}
            {confirmDiscard ? (
              <>
                <p className="text-[15px]">
                  <strong>Wirklich verwerfen?</strong> Das Training und{" "}
                  {anyDone ? `alle ${totals.workingSets} erledigten Sätze werden` : "alle Eingaben werden"} gelöscht. Das lässt sich nicht rückgängig machen.
                </p>
                <Button size="lg" variant="danger" disabled={busy} onClick={() => finish("discard")}>
                  {busy ? "Wird verworfen …" : "Endgültig verwerfen"}
                </Button>
                <Button size="lg" variant="secondary" disabled={busy} onClick={() => setConfirmDiscard(false)}>
                  Zurück
                </Button>
              </>
            ) : (
              <>
                <p className="text-[15px]">
                  {anyDone
                    ? "Erledigte Sätze bleiben gespeichert. Das Training zählt als abgebrochen und blockiert den nächsten Trainingstag nicht."
                    : "Du hast noch keinen Arbeitssatz abgehakt."}
                </p>
                {anyDone ? (
                  <Button size="lg" disabled={busy} onClick={() => finish("abort")}>
                    {busy ? "Wird gespeichert …" : "Als abgebrochen speichern"}
                  </Button>
                ) : null}
                <Button size="lg" variant="danger" disabled={busy} onClick={() => setConfirmDiscard(true)}>
                  Training verwerfen
                </Button>
                <Button size="lg" variant="secondary" disabled={busy} onClick={closeFinish}>
                  Weiter trainieren
                </Button>
              </>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {finishError ? <Notice tone="danger">{finishError}</Notice> : null}
            {open > 0 && anyDone ? (
              <p className="text-[15px]">
                Noch <strong>{open}</strong> {open === 1 ? "Satz" : "Sätze"} offen. Trotzdem abschließen?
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
            <Button size="lg" variant="secondary" disabled={busy} onClick={closeFinish}>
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

const STATE_LABEL: Record<ExerciseState, string> = { done: "erledigt", partial: "angefangen", open: "offen", skipped: "übersprungen" };

/**
 * Horizontale Übungsleiste: kleine Bilder aller Übungen, aktuelle Übung hervorgehoben, erledigte mit
 * Haken, angefangene mit Punkt, übersprungene gedimmt. Antippen wechselt sofort; die Leiste scrollt
 * die gewählte Übung mittig ins Bild.
 */
function ExerciseNav({
  workout: w,
  selectedId,
  labels,
  onSelect,
  onAdd,
  adding,
}: {
  workout: Workout;
  selectedId: string | null;
  labels: Map<string, string>;
  onSelect: (id: string) => void;
  onAdd: (() => void) | null;
  adding: boolean;
}) {
  const scroller = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const list = scroller.current;
    const el = list?.querySelector<HTMLElement>(`[data-ex="${selectedId}"]`);
    if (!list || !el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    list.scrollTo({ left: el.offsetLeft - list.clientWidth / 2 + el.clientWidth / 2, behavior: reduce ? "auto" : "smooth" });
  }, [selectedId]);
  if (!w.exercises.length) return null;
  return (
    <nav aria-label="Übungen dieses Trainings">
      <ol ref={scroller} className="flex gap-1.5 overflow-x-auto px-3 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {w.exercises.map((ex, i) => {
          const info = getExercise(ex.exerciseId);
          const state = exerciseState(ex);
          const active = ex.id === selectedId;
          return (
            <li key={ex.id} data-ex={ex.id} className="shrink-0">
              <button
                type="button"
                onClick={() => onSelect(ex.id)}
                aria-current={active ? "step" : undefined}
                aria-label={`${i + 1}. ${info?.nameDe ?? "Übung"}: ${STATE_LABEL[state]}`}
                className={cn(
                  "relative block rounded-xl p-0.5 transition-[box-shadow,opacity] duration-150",
                  active ? "ring-2 ring-primary" : "ring-1 ring-transparent",
                  state === "skipped" && "opacity-40",
                  state === "done" && !active && "opacity-70",
                )}
              >
                <ExerciseThumb exercise={info} size="sm" className={cn(state === "open" && !active && "opacity-80")} />
                {labels.get(ex.id) ? (
                  <span className="absolute -left-1 -top-1 rounded bg-primary px-1 text-[9px] font-bold leading-[14px] text-on-primary">
                    {labels.get(ex.id)}
                  </span>
                ) : null}
                {state === "done" ? (
                  <span
                    className="absolute -bottom-1 -right-1 grid size-4 place-items-center rounded-full bg-primary text-on-primary ring-2 ring-bg"
                    aria-hidden
                  >
                    <Check className="size-3" strokeWidth={3} />
                  </span>
                ) : state === "partial" ? (
                  <span className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full bg-warning ring-2 ring-bg" aria-hidden />
                ) : null}
              </button>
            </li>
          );
        })}
        {onAdd ? (
          <li className="shrink-0">
            <button
              type="button"
              onClick={onAdd}
              disabled={adding}
              aria-label="Übung hinzufügen"
              className="grid size-[48px] place-items-center rounded-xl border border-dashed border-border text-muted hover:text-text"
            >
              <Plus className="h-5 w-5" />
            </button>
          </li>
        ) : null}
      </ol>
    </nav>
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
  const online = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
  const status = workoutStatus(workout, plannedFromWorkout(workout));
  const totals = workoutTotals(workout);
  const done = finalized.includes(workout.id);
  useEffect(() => {
    if (done) router.replace(`/training/history/${workout.id}?done=1`);
  }, [done, router, workout.id]);
  const problem = !online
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
      <ButtonLink href="/training">Zum Training</ButtonLink>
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
    openSessionsForResume()
      .then((s) => alive && setOpen(s))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return open.length ? <ActiveWorkoutBanner open={open} /> : null;
}

const POSITION_KEY = "spotter:workout-position";

/** Gewählte Übung des laufenden Trainings merken (überlebt Neuladen und App-Wechsel). */
function rememberPosition(workoutId: string, exerciseId: string) {
  try {
    localStorage.setItem(POSITION_KEY, JSON.stringify({ workoutId, exerciseId }));
  } catch {
    /* Speicher voll oder gesperrt: dann gilt die Übung mit dem nächsten offenen Satz */
  }
}

function rememberedPosition(w: Workout): string | null {
  try {
    const raw = JSON.parse(localStorage.getItem(POSITION_KEY) ?? "null") as { workoutId?: string; exerciseId?: string } | null;
    if (raw?.workoutId !== w.id || !raw.exerciseId) return null;
    return w.exercises.some((e) => e.id === raw.exerciseId) ? raw.exerciseId : null;
  } catch {
    return null;
  }
}
