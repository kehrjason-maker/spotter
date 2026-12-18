"use client";

import { ChevronDown, Disc3, History, Info, MoreHorizontal, Plus, Trash2, Trophy, Undo2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { ExerciseThumb } from "@/components/training/exercise-thumb";
import { cn } from "@/lib/cn";
import { countDe, formatDecimalDe, formatNumberDe } from "@/lib/dates";
import { getExercise, loadModeOf } from "@/lib/domain/exercises/catalog";
import { equipmentLine as equipmentLineOf } from "@/lib/domain/exercises/equipment-line";
import { recommendationHeadline } from "@/lib/domain/progression/display";
import {
  bestSetE1rm,
  completedWorkingSets,
  implausibleWeight,
  restSecondsFor,
  rirToRpe,
  rpeToRir,
  setE1rm,
  type ExercisePref,
  type PastSession,
  type PreviousSet,
  type Workout,
  type WorkoutExercise,
  type WorkoutSet,
} from "@/lib/domain/workout/session";
import { checkSetInput, type SetInputField } from "@/lib/domain/workout/set-input";
import { describeSet, isNumberedSet, SET_TYPE_INFO, SET_TYPES, type LoadMode, type SetType } from "@/lib/domain/workout/sets";
import { setComparison, type SetComparison } from "@/lib/domain/workout/set-compare";
import { dispatch } from "@/lib/workout/store";
import { setWorkoutPrefs, useWorkoutPrefs } from "@/lib/workout/prefs";
import { primeAudio } from "@/lib/workout/signal";
import { formatClock } from "./use-workout";
import { PlateSheet, type PlateTarget } from "./plate-calculator";
import { barTypeOf } from "@/lib/domain/workout/plates";

export function equipmentLine(exerciseId: string): string {
  return equipmentLineOf(getExercise(exerciseId));
}

const dateDe = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "long" });
const shortDateDe = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "short" });

/**
 * Eine Übung im Trainingsmodus: großer Name, Gerät, Bild, Vorgabe, Aufwärm- und Arbeitssätze getrennt,
 * darunter die letzte Leistung derselben Übung.
 */
export function ExerciseView({
  ex,
  index,
  total,
  onMenu,
  superset,
  pref,
  onSetMenu,
  currentSetId,
  onCompleted,
  isEdit,
}: {
  ex: WorkoutExercise;
  index: number;
  total: number;
  onMenu: () => void;
  superset?: string;
  pref?: ExercisePref;
  onSetMenu: (setId: string) => void;
  currentSetId: string | null;
  onCompleted: (exId: string, setId: string, label: string) => void;
  isEdit: boolean;
}) {
  const info = getExercise(ex.exerciseId);
  const name = info?.nameDe ?? ex.exerciseId;
  const mode = loadModeOf(ex.exerciseId);
  const { effortScale, showRir } = useWorkoutPrefs();
  const [showReason, setShowReason] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const done = completedWorkingSets(ex).length;
  const working = ex.sets.filter((s) => s.type !== "warmup");
  const warmups = ex.sets.filter((s) => s.type === "warmup");
  const warmupsDone = warmups.filter((s) => s.completedAt).length;
  // Aufwärmsätze: offen, solange noch keiner der Arbeitssätze erledigt ist; danach eingeklappt.
  const [warmupOpen, setWarmupOpen] = useState(() => done === 0 && warmupsDone < warmups.length);
  const target = ex.plan?.targetRir ?? null;
  const targetText = target === null ? "" : effortScale === "rpe" ? ` · RPE ${formatNumberDe(rirToRpe(target) as number)}` : ` · RIR ${formatNumberDe(target)}`;
  const rest = restSecondsFor(ex, pref ? { [ex.exerciseId]: pref } : null);
  const head = recommendationHeadline(ex.recommendation, mode);
  const showE1rm = mode === "load";
  const grid = setGrid(showRir, showE1rm);
  let workingNo = 0;
  let warmNo = 0;
  const otherNo = new Map<SetType, number>();
  const prevNumbered = ex.previous.filter((p) => !p.type || isNumberedSet(p.type));
  const barType = barTypeOf(info, mode);
  const [platesOpen, setPlatesOpen] = useState(false);
  const plateTarget = barType ? plateTargetOf(ex, currentSetId) : null;

  const row = (s: WorkoutSet) => {
    const numbered = isNumberedSet(s.type);
    if (numbered) workingNo++;
    else if (s.type === "warmup") warmNo++;
    else otherNo.set(s.type, (otherNo.get(s.type) ?? 0) + 1);
    const label = numbered ? `${SET_TYPE_INFO[s.type].short}${workingNo}` : s.type === "warmup" ? `A${warmNo}` : SET_TYPE_INFO[s.type].short;
    const prev = numbered ? (prevNumbered[workingNo - 1] ?? null) : null;
    return (
      <SetRow
        key={s.id}
        exId={ex.id}
        set={s}
        label={label}
        ordinal={numbered ? null : s.type === "warmup" ? warmNo : (otherNo.get(s.type) ?? null)}
        prev={prev}
        compare={numbered ? setComparison(ex, workingNo - 1, mode) : null}
        firstTime={ex.previous.length === 0}
        exerciseName={name}
        effortScale={effortScale}
        showRir={showRir}
        showE1rm={showE1rm}
        grid={grid}
        mode={mode}
        onTypeMenu={() => onSetMenu(s.id)}
        current={s.id === currentSetId}
        onCompleted={onCompleted}
        weightHint={!s.completedAt && mode === "load" ? implausibleWeight(s.weightKg, ex.previous) : null}
      />
    );
  };

  return (
    <section className={cn("animate-exercise-in", ex.skipped && "opacity-60")} aria-label={name}>
      <div className="flex items-start gap-3 px-4 pt-4">
        <ExerciseThumb exercise={info} size="lg" className="size-20" />
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-medium text-muted tabular">
            Übung {index + 1} von {total}
            {superset ? <span className="ml-1.5 font-semibold text-primary">· Supersatz {superset}</span> : null}
          </p>
          <h2 className="text-[22px] font-bold leading-tight tracking-tight [overflow-wrap:anywhere]">{name}</h2>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="text-[14px] text-muted">{equipmentLine(ex.exerciseId)}</p>
            {barType ? (
              <button
                type="button"
                onClick={() => setPlatesOpen(true)}
                aria-label={`Scheibenrechner für ${name}`}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-surface-2 px-2 text-[13px] font-medium text-muted hover:text-text"
              >
                <Disc3 className="h-4 w-4" aria-hidden /> Scheiben
              </button>
            ) : null}
          </div>
        </div>
        <button
          type="button"
          onClick={onMenu}
          aria-label={`Optionen für ${name}`}
          className="-mr-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-text"
        >
          <MoreHorizontal className="h-5 w-5" />
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 px-4 text-[13px] tabular">
        <span className="rounded-lg bg-surface-2 px-2 py-1 font-medium">
          {ex.plan
            ? mode === "time"
              ? `${countDe(ex.plan.sets, "Satz", "Sätze")} halten${targetText}`
              : `${ex.plan.sets} × ${ex.plan.repMin}–${ex.plan.repMax} Wdh.${targetText}`
            : "Zusätzliche Übung"}
        </span>
        <span className="rounded-lg bg-surface-2 px-2 py-1 text-muted">
          Pause {formatClock(rest)}
          {pref?.restSeconds != null ? " (eigene)" : ""}
        </span>
        <span className={cn("ml-auto font-medium", working.length > 0 && done === working.length ? "text-primary" : "text-muted")}>
          {done}/{working.length} erledigt
        </span>
      </div>

      {head || ex.recommendation ? (
        <div className="mx-4 mt-2">
          <button
            type="button"
            onClick={() => setShowReason((v) => !v)}
            className="flex w-full items-center gap-2 rounded-xl border border-primary/30 bg-primary-soft/60 px-3 py-2 text-left text-[13px]"
            aria-expanded={showReason}
            aria-label={`Empfehlung vorbelegt: ${head?.label ?? "Empfehlung"}${head ? ` · ${head.text}` : ""}`}
          >
            <Info className="h-4 w-4 shrink-0 text-primary" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="font-semibold text-primary">{head?.label ?? "Empfehlung"}</span>
              {head ? <span className="tabular"> · {head.text}</span> : null}
              <span className="text-muted"> · vorbelegt</span>
            </span>
            <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted transition-transform", showReason && "rotate-180")} aria-hidden />
          </button>
          {showReason && ex.recommendation ? (
            <p className="px-1 pt-1.5 text-[13px] text-muted">{ex.recommendation.reason} Du kannst jeden Wert überschreiben.</p>
          ) : null}
        </div>
      ) : null}

      {mode === "assisted" ? (
        <p className="mx-4 mt-2 text-[13px] text-muted">kg = Unterstützung (Gegengewicht/Band): weniger ist schwerer.</p>
      ) : mode === "time" ? (
        <p className="mx-4 mt-2 text-[13px] text-muted">Trage die gehaltene Zeit in Sekunden ein; kg nur bei Zusatzgewicht.</p>
      ) : null}
      {pref?.note ? (
        <p className="mx-4 mt-2 text-[13px]">
          <span className="text-muted">Notiz: </span>
          {pref.note}
        </p>
      ) : null}
      {ex.notes ? (
        <p className="mx-4 mt-1 text-[13px]">
          <span className="text-muted">Heute: </span>
          {ex.notes}
        </p>
      ) : null}

      <div className="mt-3 px-2">
        {warmups.length ? (
          <div className="mb-2 rounded-2xl bg-surface/60">
            <button
              type="button"
              onClick={() => setWarmupOpen((v) => !v)}
              aria-expanded={warmupOpen}
              className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-[14px] font-semibold"
            >
              <ChevronDown className={cn("h-4 w-4 text-muted transition-transform", !warmupOpen && "-rotate-90")} aria-hidden />
              Aufwärmen
              <span className="font-normal text-muted tabular">
                · {warmupsDone}/{warmups.length}
              </span>
            </button>
            {warmupOpen ? (
              <div className="px-1 pb-1">
                <SetHeader grid={grid} mode={mode} showRir={showRir} showE1rm={showE1rm} effortScale={effortScale} toggle={false} />
                {ex.sets.map((s) => (s.type === "warmup" ? row(s) : null))}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="rounded-2xl bg-surface px-1 pb-1 pt-2">
          <p className="px-3 pb-1 text-[14px] font-semibold">Arbeitssätze</p>
          <SetHeader grid={grid} mode={mode} showRir={showRir} showE1rm={showE1rm} effortScale={effortScale} />
          {ex.sets.map((s) => (s.type !== "warmup" ? row(s) : null))}
          <div className="flex items-center gap-2 px-2 pt-1">
            {/* Satz entfernen steht im Satzmenü (Satznummer antippen), damit hier nur die häufige Aktion bleibt. */}
            <button
              type="button"
              onClick={() => dispatch({ type: "addSet", exerciseId: ex.id })}
              className="inline-flex h-10 items-center gap-1 rounded-lg px-2 text-sm font-medium text-muted hover:bg-surface-2 hover:text-text"
            >
              <Plus className="h-4 w-4" /> Satz
            </button>
            {!isEdit ? <span className="ml-auto pr-1 text-[11px] text-muted">Grau = Vorschlag · Haken übernimmt</span> : null}
          </div>
        </div>
      </div>

      <PreviousPerformance ex={ex} mode={mode} onHistory={() => setHistoryOpen(true)} />
      <HistorySheet open={historyOpen} onClose={() => setHistoryOpen(false)} name={name} history={ex.history ?? []} mode={mode} exerciseId={ex.exerciseId} />
      {barType ? <PlateSheet open={platesOpen} onClose={() => setPlatesOpen(false)} exerciseName={name} barType={barType} target={plateTarget} /> : null}
    </section>
  );
}

/** Satz für den Scheibenrechner: der aktuelle Satz dieser Übung, sonst der erste offene. */
function plateTargetOf(ex: WorkoutExercise, currentSetId: string | null): PlateTarget | null {
  let numbered = 0;
  const count = new Map<SetType, number>();
  let pick: PlateTarget | null = null;
  for (const s of ex.sets) {
    let n: number;
    if (isNumberedSet(s.type)) n = ++numbered;
    else {
      n = (count.get(s.type) ?? 0) + 1;
      count.set(s.type, n);
    }
    if (s.completedAt) continue;
    const label = isNumberedSet(s.type) ? `Satz ${n}` : `${SET_TYPE_INFO[s.type].name} ${n}`;
    const t = { exerciseId: ex.id, setId: s.id, label, weightKg: s.weightKg };
    if (s.id === currentSetId) return t;
    pick ??= t;
  }
  return pick;
}

function SetHeader({
  grid,
  mode,
  showRir,
  showE1rm,
  effortScale,
  toggle = true,
}: {
  grid: string;
  mode: LoadMode;
  showRir: boolean;
  showE1rm: boolean;
  effortScale: "rir" | "rpe";
  /** Nur eine Kopfzeile (Arbeitssätze) schaltet RIR/RPE um, sonst gäbe es den Schalter doppelt. */
  toggle?: boolean;
}) {
  return (
    <div className={cn(GRID, "px-2 pb-1 text-[11px] font-medium uppercase tracking-wide text-muted")} style={{ gridTemplateColumns: grid }}>
      <span>Satz</span>
      <span className="text-center" title={mode === "assisted" ? "Unterstützung in kg" : undefined}>
        {mode === "assisted" ? "Hilfe kg" : "kg"}
      </span>
      <span className="text-center">{mode === "time" ? "Sek." : "Wdh."}</span>
      {showRir && !toggle ? <span className="text-center">{effortScale === "rir" ? "RIR" : "RPE"}</span> : null}
      {showRir && toggle ? (
        <button
          type="button"
          onClick={() => setWorkoutPrefs({ effortScale: effortScale === "rir" ? "rpe" : "rir" })}
          className="-my-2 h-8 text-center uppercase underline decoration-dotted underline-offset-2"
          aria-label={`Anstrengung als ${effortScale === "rir" ? "RPE" : "RIR"} anzeigen`}
          title="RIR = Wiederholungen in Reserve, RPE = 10 − RIR"
        >
          {effortScale === "rir" ? "RIR" : "RPE"}
        </button>
      ) : null}
      {showE1rm ? (
        <span className="text-center" title="Geschätztes 1RM (Epley, bis 15 Wdh.)">
          1RM
        </span>
      ) : null}
      <span className="sr-only">Erledigt</span>
    </div>
  );
}

/** Spalten der Satzzeile: Satz · kg · Wdh. · [RIR] · [1RM] · Haken. */
function setGrid(rir: boolean, e1rm: boolean): string {
  return ["2rem", "minmax(0,1fr)", "minmax(0,0.85fr)", ...(rir ? ["2.6rem"] : []), ...(e1rm ? ["2.6rem"] : []), "3rem"].join(" ");
}
const GRID = "grid items-center gap-1 sm:gap-1.5";

/** Wird beim Abhaken gesetzt; der danach aktuelle Satz scrollt einmal in den sichtbaren Bereich. */
let scrollToNextSet = false;
/** Kurz nach dem Abhaken bleibt ein weiterer Tipp auf den Haken wirkungslos (Doppelklick). */
const REOPEN_GUARD_MS = 1500;

function SetRow({
  exId,
  set,
  label,
  ordinal,
  prev,
  compare,
  firstTime,
  exerciseName,
  effortScale,
  showRir,
  showE1rm,
  grid,
  mode,
  onTypeMenu,
  weightHint,
  current,
  onCompleted,
}: {
  current: boolean;
  exId: string;
  set: WorkoutSet;
  label: string;
  /** Laufende Nummer für Aufwärm-/Drop-Sätze (eindeutige Bedienhilfen-Namen). */
  ordinal: number | null;
  prev: PreviousSet | null;
  /** Nur gezählte Sätze: letzte Leistung und (falls abgeleitet) Ziel für genau diesen Satz. */
  compare: SetComparison | null;
  /** Übung noch nie trainiert: keine Vergleichswerte vorhanden. */
  firstTime: boolean;
  exerciseName: string;
  effortScale: "rir" | "rpe";
  showRir: boolean;
  showE1rm: boolean;
  grid: string;
  mode: LoadMode;
  onTypeMenu: () => void;
  weightHint: string | null;
  onCompleted: (exId: string, setId: string, label: string) => void;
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
  // Vorschlag (Empfehlung, letzte Leistung) gedämpft; eigene Eingabe normal; erledigt grün hinterlegt.
  const suggestion = !done && !set.edited;
  const rowRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!current || !scrollToNextSet) return;
    scrollToNextSet = false;
    const el = rowRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    // Nur scrollen, wenn der Satz hinter Kopfzeile oder Pausenleiste verschwinden würde.
    if (r.top < 150 || r.bottom > window.innerHeight - 190) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    }
  }, [current]);
  const cell = current ? "h-12 text-[18px] font-semibold" : "h-11";
  const e1rm = showE1rm && set.type !== "warmup" ? setE1rm(set) : null;
  return (
    <>
      <div
        ref={rowRef}
        data-current={current || undefined}
        style={{ gridTemplateColumns: grid }}
        className={cn(
          GRID,
          "rounded-xl px-2 transition-colors duration-150",
          current ? "my-1 bg-surface-2 py-2 ring-1 ring-primary/60" : "py-1",
          done && "bg-primary-soft",
        )}
      >
        <button
          type="button"
          onClick={onTypeMenu}
          className={cn(
            "rounded-lg text-center text-sm font-semibold tabular hover:bg-surface-2",
            current ? "h-12 text-primary" : "h-11",
            set.type === "warmup" && "text-muted",
            (set.type === "drop" || set.type === "top" || set.type === "backoff") && "text-warning",
          )}
          aria-label={`${exerciseName}, ${setName}: Satztyp ${typeName}, Satzoptionen öffnen`}
          title={`${typeName} – Satzoptionen: Typ ändern, wieder öffnen, entfernen`}
        >
          {label}
        </button>
        <NumberCell
          pending={suggestion}
          className={cell}
          value={set.weightKg}
          decimal
          field="weightKg"
          error={errors.weightKg ?? null}
          onError={reportError("weightKg")}
          describedBy={errorId}
          label={`${exerciseName}, ${setName}: ${mode === "assisted" ? "Unterstützung in kg" : mode === "time" ? "Zusatzgewicht in kg (optional)" : "Gewicht in kg"}`}
          placeholder={prev?.weightKg ? formatDecimalDe(prev.weightKg) : "kg"}
          onCommit={(v) => dispatch({ type: "updateSet", exerciseId: exId, setId: set.id, patch: { weightKg: v } })}
        />
        {mode === "time" ? (
          <NumberCell
            pending={suggestion}
            className={cell}
            value={set.durationSeconds ?? null}
            field="durationSeconds"
            error={errors.durationSeconds ?? null}
            onError={reportError("durationSeconds")}
            describedBy={errorId}
            label={`${exerciseName}, ${setName}: Dauer in Sekunden`}
            placeholder={prev?.durationSeconds ? String(prev.durationSeconds) : "s"}
            onCommit={(v) => dispatch({ type: "updateSet", exerciseId: exId, setId: set.id, patch: { durationSeconds: v } })}
          />
        ) : (
          <NumberCell
            pending={suggestion}
            className={cell}
            value={set.reps}
            field="reps"
            error={errors.reps ?? null}
            onError={reportError("reps")}
            describedBy={errorId}
            label={`${exerciseName}, ${setName}: Wiederholungen`}
            placeholder={prev ? String(prev.reps) : "–"}
            onCommit={(v) => dispatch({ type: "updateSet", exerciseId: exId, setId: set.id, patch: { reps: v } })}
          />
        )}
        {showRir ? (
          <NumberCell
            pending={suggestion}
            className={cell}
            value={effortScale === "rpe" ? rirToRpe(set.rir) : set.rir}
            decimal
            field={effortScale === "rpe" ? "rpe" : "rir"}
            error={errors.rir ?? null}
            onError={reportError("rir")}
            describedBy={errorId}
            label={`${exerciseName}, ${setName}: ${effortScale === "rpe" ? "RPE, Anstrengung 1 bis 10" : "Wiederholungen in Reserve"} (optional)`}
            placeholder="–"
            onCommit={(v) => dispatch({ type: "updateSet", exerciseId: exId, setId: set.id, patch: { rir: effortScale === "rpe" ? rpeToRir(v) : v } })}
          />
        ) : null}
        {showE1rm ? (
          <span
            className={cn("text-center text-[12px] tabular", done ? "font-semibold text-text" : "text-muted")}
            aria-label={e1rm !== null ? `Geschätztes 1RM ${formatNumberDe(e1rm, 0)} kg` : "Geschätztes 1RM unbekannt"}
          >
            {e1rm !== null ? formatNumberDe(e1rm, 0) : "–"}
          </span>
        ) : null}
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
            if ("vibrate" in navigator) navigator.vibrate?.(15);
            scrollToNextSet = true;
            dispatch({ type: "completeSet", exerciseId: exId, setId: set.id });
            onCompleted(exId, set.id, setName);
          }}
          disabled={!done && !canComplete}
          aria-pressed={done}
          aria-label={`${exerciseName}, ${setName} ${done ? "abgehakt" : "erledigt"}`}
          aria-describedby={errorList.length ? errorId : undefined}
          title={!done && errorList.length ? "Erst die markierte Eingabe korrigieren" : undefined}
          className={cn(
            "grid place-items-center justify-self-end rounded-xl border-2 disabled:opacity-40",
            current ? "h-12 w-12" : "h-11 w-11",
            done
              ? "animate-pop border-primary bg-primary text-on-primary"
              : current
                ? "border-primary bg-transparent text-primary hover:bg-primary-soft"
                : "border-border bg-surface-2 text-muted hover:text-text",
          )}
        >
          <CheckMark />
        </button>
      </div>
      {current && !done && compare ? (
        <p className="flex flex-wrap gap-x-3 px-2 pb-1 text-[13px] tabular" aria-label={`${setName}: Vergleichswerte`}>
          {compare.last ? (
            <span>
              <span className="text-muted">Letztes Mal </span>
              <span className="font-medium">{compare.last}</span>
            </span>
          ) : null}
          {compare.target ? (
            <span>
              <span className="text-muted">Ziel heute </span>
              <span className="font-semibold text-primary">{compare.target}</span>
            </span>
          ) : null}
          {!compare.last && !compare.target ? <span className="text-muted">{firstTime ? "Erstes Mal – noch keine Vergleichswerte" : "Beim letzten Mal kein Satz an dieser Stelle"}</span> : null}
        </p>
      ) : null}
      {errorList.length ? (
        <p id={errorId} className="px-2 pb-1 text-[12px] font-medium text-danger" role="alert">
          {errorList.join(" ")} {done ? "" : "Satz erst nach Korrektur abhakbar."}
        </p>
      ) : null}
      {weightHint && !errors.weightKg ? (
        <p className="px-2 pb-1 text-right text-[12px] text-warning" role="status">
          {weightHint}
        </p>
      ) : null}
    </>
  );
}

function CheckMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M20 6 9 17l-5-5" />
    </svg>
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
  /** Vorschlag, noch nicht vom Nutzer eingetragen oder bestätigt: gedämpft anzeigen. */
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
      autoComplete="off"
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
        "h-11 w-full min-w-0 rounded-lg border border-border bg-bg px-1 text-center text-[16px] font-medium tabular placeholder:font-normal placeholder:text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30",
        pending && "font-normal text-muted focus:text-text",
        className,
        error && "border-danger text-danger focus:border-danger focus:ring-danger/30",
      )}
    />
  );
}

/** „Letztes Training“ direkt unter den Arbeitssätzen: Sätze, geschätztes 1RM, Rekord und Veränderung heute. */
function PreviousPerformance({ ex, mode, onHistory }: { ex: WorkoutExercise; mode: LoadMode; onHistory: () => void }) {
  const prev = ex.previous.filter((p) => p.type !== "warmup");
  const prevBest = mode === "load" ? bestSetE1rm(prev) : null;
  const todayBest = mode === "load" ? bestSetE1rm(completedWorkingSets(ex)) : null;
  const diff = prevBest !== null && todayBest !== null ? Math.round((todayBest - prevBest) * 10) / 10 : null;
  const record = ex.bestE1rm ?? null;
  const newRecord = record !== null && todayBest !== null && todayBest > record;
  let n = 0;
  return (
    <div className="mx-2 mt-3 rounded-2xl border border-border px-3 py-3" role="region" aria-label="Letztes Training">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-[14px] font-semibold">
          Letztes Training
          {ex.previousDate ? <span className="font-normal text-muted"> · {dateDe.format(new Date(ex.previousDate))}</span> : null}
        </p>
        {prevBest !== null ? <p className="text-[12px] text-muted tabular">1RM ≈ {formatNumberDe(prevBest, 1)} kg</p> : null}
      </div>
      {prev.length ? (
        <ul className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[14px] tabular sm:grid-cols-3">
          {prev.map((p, i) => {
            const numbered = !p.type || isNumberedSet(p.type);
            if (numbered) n++;
            return (
              <li key={i} className="flex gap-1.5">
                <span className="w-12 shrink-0 text-muted">{numbered ? `Satz ${n}` : SET_TYPE_INFO[p.type!].name}</span>
                <span>{describePast(p, mode)}</span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-1 text-[13px] text-muted">Noch keine frühere Einheit dieser Übung.</p>
      )}
      {record !== null || diff !== null ? (
        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] tabular">
          {record !== null ? (
            <span className={cn("inline-flex items-center gap-1", newRecord ? "font-semibold text-primary" : "text-muted")}>
              <Trophy className="h-3.5 w-3.5" aria-hidden />
              {newRecord ? `Neuer Rekord: 1RM ≈ ${formatNumberDe(todayBest!, 1)} kg` : `Rekord 1RM ≈ ${formatNumberDe(record, 1)} kg`}
            </span>
          ) : null}
          {diff !== null ? (
            <span className={cn(diff > 0 ? "text-primary" : diff < 0 ? "text-warning" : "text-muted")}>
              Heute {diff > 0 ? "+" : diff < 0 ? "−" : "±"}
              {formatNumberDe(Math.abs(diff), 1)} kg 1RM
            </span>
          ) : null}
        </p>
      ) : null}
      {(ex.history?.length ?? 0) > 0 ? (
        <button
          type="button"
          onClick={onHistory}
          className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-lg px-1 text-[13px] font-medium text-muted hover:text-text"
        >
          <History className="h-4 w-4" aria-hidden /> Verlauf ({ex.history!.length} {ex.history!.length === 1 ? "Einheit" : "Einheiten"})
        </button>
      ) : null}
    </div>
  );
}

function describePast(p: { weightKg: number | null; reps: number; durationSeconds?: number | null }, mode: LoadMode): string {
  if (mode === "time") return describeSet(p, mode);
  if (mode === "assisted") return p.weightKg ? `−${formatDecimalDe(p.weightKg)} kg × ${p.reps}` : `${p.reps} Wdh.`;
  return p.weightKg ? `${formatDecimalDe(p.weightKg)} kg × ${p.reps}` : `${p.reps} Wdh.`;
}

/** Kompakte Historie ohne den Trainingsmodus zu verlassen (lokal gespeichert, funktioniert offline). */
function HistorySheet({
  open,
  onClose,
  name,
  history,
  mode,
  exerciseId,
}: {
  open: boolean;
  onClose: () => void;
  name: string;
  history: PastSession[];
  mode: LoadMode;
  exerciseId: string;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={`Verlauf · ${name}`}>
      <ul className="divide-y divide-border">
        {history.map((h) => {
          const work = h.sets.filter((s) => s.type !== "warmup");
          const best = mode === "load" ? bestSetE1rm(work) : null;
          return (
            <li key={h.date} className="py-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[14px] font-medium">{shortDateDe.format(new Date(h.date))}</span>
                {best !== null ? <span className="text-[12px] text-muted tabular">1RM ≈ {formatNumberDe(best, 1)} kg</span> : null}
              </div>
              <p className="text-[13px] text-muted tabular">
                {work.map((s) => describePast(s, mode) + (s.rir !== null ? ` @${formatNumberDe(s.rir)}` : "")).join(" · ")}
              </p>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-[12px] text-muted">
        Die letzten {history.length} gespeicherten Einheiten. Vollständiger Verlauf mit Diagramm auf der{" "}
        <a href={`/training/exercises/${exerciseId}`} className="underline">
          Übungsseite
        </a>{" "}
        (das Training läuft im Hintergrund weiter).
      </p>
    </Sheet>
  );
}

/** Satztyp wählen, Satz wieder öffnen oder entfernen. */
export function SetTypeSheet({ workout, target, onClose }: { workout: Workout; target: { exId: string; setId: string } | null; onClose: () => void }) {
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
