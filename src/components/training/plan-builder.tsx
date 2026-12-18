"use client";

import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChartNoAxesColumn,
  ChevronDown,
  Copy,
  CopyPlus,
  GripVertical,
  Link2,
  ListChecks,
  Minus,
  Pencil,
  Plus,
  Replace,
  Timer,
  Trash2,
  Unlink,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { Menu, MenuButton } from "@/components/ui/menu";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { useSortable } from "@/components/ui/sortable";
import { ExercisePicker } from "@/components/workout/exercise-picker";
import { cn } from "@/lib/cn";
import { WEEKDAY_LONG_DE, WEEKDAY_SHORT_DE, countDe, formatNumberDe } from "@/lib/dates";
import { getExercise } from "@/lib/domain/exercises/catalog";
import { equipmentLine } from "@/lib/domain/exercises/equipment-line";
import { MUSCLE_LABELS_DE, PLANNED_MUSCLES } from "@/lib/domain/muscles";
import { buildManualPlan, defaultPrescription, MANUAL_LIMITS, type ManualContext, type ManualDay, type ManualExercise } from "@/lib/domain/training/manual";
import { muscleLevels, muscleLoad, rankedMuscles } from "@/lib/domain/training/muscle-map";
import { applyBulk, copyDay, type BulkPatch } from "@/lib/domain/training/plan-edit";
import { groupLabels, normalizeGroups, toggleGroup } from "@/lib/domain/training/supersets";
import { useCustomExercises } from "@/lib/workout/custom-exercises";
import { saveManualPlan, savePlanEdit } from "@/server/plan-actions";
import { bundleIssues } from "@/lib/domain/training/issues";
import { ExerciseThumb } from "./exercise-thumb";
import { MuscleMap } from "./muscle-map";

const DRAFT_KEY = "spotter-plan-draft-v1";
const newId = () => crypto.randomUUID();

interface Draft {
  name: string;
  days: ManualDay[];
}

/** Im Editor bekommt jede Übung und jeder Tag eine stabile Kennung (für Drag-and-drop); gespeichert wird ohne. */
type EdExercise = ManualExercise & { key: string };
type EdDay = Omit<ManualDay, "exercises"> & { key: string; exercises: EdExercise[] };
interface EdDraft {
  name: string;
  days: EdDay[];
}

const withKeys = (d: Draft): EdDraft => ({
  name: d.name,
  days: d.days.map((day) => ({
    ...day,
    key: (day as Partial<EdDay>).key ?? newId(),
    exercises: day.exercises.map((e) => ({ ...e, key: (e as Partial<EdExercise>).key ?? newId() })),
  })),
});

function omitKey<T extends { key: string }>(value: T): Omit<T, "key"> {
  const copy: Partial<T> = { ...value };
  delete copy.key;
  return copy as Omit<T, "key">;
}

const stripKeys = (d: EdDraft): Draft => ({
  name: d.name,
  days: d.days.map((day) => ({ ...omitKey(day), exercises: day.exercises.map((e) => omitKey(e)) })),
});

export type BuilderMode = { kind: "new" } | { kind: "edit"; planId: string; expectedVersion: number; isActive: boolean };

const REST_OPTIONS = [0, 30, 45, 60, 75, 90, 120, 150, 180, 210, 240, 300, 360, 420, 480, 600];
const restText = (s: number) => (s === 0 ? "keine" : s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`);
const repsText = (e: ManualExercise) => (e.repMin === e.repMax ? `${e.repMin}` : `${e.repMin}–${e.repMax}`);

/**
 * Planeditor: ganzer Plan in einer Ansicht. Oben Abbrechen, Name und Planüberblick, darunter
 * Tage als Tabs (verschiebbar), für den gewählten Tag Kennzahlen, Muskelkarte und Übungen
 * (verschiebbar, Sätze/Wiederholungen direkt antippbar). Speichern sitzt fest unten.
 * Wechsel zwischen Tagen verliert nichts: Es gibt nur einen Entwurf (zusätzlich lokal gesichert).
 */
export function PlanBuilder({
  initial,
  ctx,
  mode,
  userId,
  initialDay = 0,
  cancelHref,
  draftSource,
}: {
  initial: Draft;
  ctx: ManualContext;
  mode: BuilderMode;
  userId: string;
  initialDay?: number;
  cancelHref: string;
  /** „generator“: Der Entwurf kommt aus dem Plan-Generator („Im Editor anpassen“). */
  draftSource?: "generator";
}) {
  useCustomExercises();
  // Entwürfe getrennt je Plan (Bearbeiten) bzw. für neue Pläne.
  const draftKey = mode.kind === "edit" ? `${DRAFT_KEY}:${userId}:${mode.planId}:${mode.expectedVersion}` : `${DRAFT_KEY}:${userId}`;
  const router = useRouter();
  const [start] = useState(() => withKeys(initial));
  const [draft, setDraft] = useState<EdDraft>(start);
  const [current, setCurrent] = useState(() => Math.min(Math.max(0, initialDay), initial.days.length - 1));
  const [restored, setRestored] = useState(false);
  const [picker, setPicker] = useState(false);
  const [replacing, setReplacing] = useState<string | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [focusField, setFocusField] = useState<EditorField>("sets");
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [overviewOpen, setOverviewOpen] = useState(false);
  const [removeDayOpen, setRemoveDayOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Entwurf wiederherstellen (neue Pläne; beim Bearbeiten nur ein Entwurf derselben Planversion)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        const saved = withKeys(JSON.parse(raw) as Draft);
        // eslint-disable-next-line react-hooks/set-state-in-effect -- einmalige Wiederherstellung nach Mount
        setDraft(saved);
        setCurrent((c) => Math.min(c, Math.max(0, saved.days.length - 1)));
        setRestored(true);
      }
    } catch {
      /* defekter Entwurf wird ignoriert */
    }
  }, [draftKey]);

  useEffect(() => {
    try {
      localStorage.setItem(draftKey, JSON.stringify(draft));
    } catch {
      /* Speicher voll */
    }
  }, [draft, draftKey]);

  const plain = useMemo(() => stripKeys(draft), [draft]);
  const dirty = useMemo(() => JSON.stringify(plain) !== JSON.stringify(stripKeys(start)), [plain, start]);
  const result = useMemo(() => buildManualPlan(plain.days, ctx), [plain.days, ctx]);
  const errors = result.issues.filter((i) => i.severity === "error");
  const warnings = result.issues.filter((i) => i.severity === "warning");
  const di = Math.min(current, draft.days.length - 1);
  const day = draft.days[di];
  const labels = useMemo(() => (day ? groupLabels(day.exercises) : []), [day]);
  const usedWeekdays = new Set(draft.days.map((d) => d.weekday).filter((w) => w !== null));

  const setDay = (i: number, fn: (d: EdDay) => EdDay) => setDraft((p) => ({ ...p, days: p.days.map((d, j) => (j === i ? fn(d) : d)) }));
  const setEx = (key: string, patch: Partial<ManualExercise>) =>
    setDay(di, (d) => ({ ...d, exercises: d.exercises.map((e) => (e.key === key ? { ...e, ...patch } : e)) }));
  const setExercises = (fn: (list: EdExercise[]) => EdExercise[]) => setDay(di, (d) => ({ ...d, exercises: normalizeGroups(fn(d.exercises), newId) }));
  const reorderExercises = (order: string[]) =>
    setExercises((list) => {
      const byKey = new Map(list.map((e) => [e.key, e]));
      const next = order.map((k) => byKey.get(k)).filter((e): e is EdExercise => Boolean(e));
      return next.length === list.length ? next : list;
    });
  const moveEx = (key: string, dir: -1 | 1) =>
    setExercises((list) => {
      const i = list.findIndex((e) => e.key === key);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= list.length) return list;
      const next = [...list];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const duplicateEx = (key: string) =>
    setExercises((list) => {
      if (list.length >= MANUAL_LIMITS.maxExercisesPerDay) return list;
      const i = list.findIndex((e) => e.key === key);
      return [...list.slice(0, i + 1), { ...list[i], key: newId(), supersetGroup: null }, ...list.slice(i + 1)];
    });
  const removeEx = (keys: Set<string>) => setExercises((list) => list.filter((e) => !keys.has(e.key)));
  const toggleSuperset = (key: string) =>
    setDay(di, (d) => ({
      ...d,
      exercises: toggleGroup(
        d.exercises,
        d.exercises.findIndex((e) => e.key === key),
        newId,
      ),
    }));

  const reorderDays = (order: string[]) => {
    const selectedKey = draft.days[di]?.key;
    setDraft((p) => {
      const byKey = new Map(p.days.map((d) => [d.key, d]));
      const next = order.map((k) => byKey.get(k)).filter((d): d is EdDay => Boolean(d));
      return next.length === p.days.length ? { ...p, days: next } : p;
    });
    // Der gewählte Tag bleibt gewählt, auch an neuer Position.
    if (selectedKey) setCurrent(Math.max(0, order.indexOf(selectedKey)));
  };
  const moveDay = (dir: -1 | 1) => {
    const j = di + dir;
    if (j < 0 || j >= draft.days.length) return;
    const order = draft.days.map((d) => d.key);
    [order[di], order[j]] = [order[j], order[di]];
    reorderDays(order);
  };
  const addDay = () => {
    if (draft.days.length >= MANUAL_LIMITS.maxDays) return;
    setDraft((p) => ({ ...p, days: [...p.days, { key: newId(), name: `Tag ${p.days.length + 1}`, weekday: null, exercises: [] }] }));
    setCurrent(draft.days.length);
    setOpenKey(null);
  };
  const duplicateDay = () => {
    if (draft.days.length >= MANUAL_LIMITS.maxDays) return;
    // Kopie direkt dahinter (ohne festen Wochentag); Übungen bekommen eigene Editor-Kennungen.
    const base = copyDay(draft.days[di], newId, `Tag ${di + 1}`);
    const copy: EdDay = { ...base, key: newId(), exercises: base.exercises.map((e) => ({ ...e, key: newId() })) };
    setDraft((p) => ({ ...p, days: [...p.days.slice(0, di + 1), copy, ...p.days.slice(di + 1)] }));
    setCurrent(di + 1);
  };
  const removeDay = () => {
    setDraft((p) => ({ ...p, days: p.days.filter((_, j) => j !== di) }));
    setCurrent(Math.max(0, di - 1));
    setRemoveDayOpen(false);
  };

  const dayTabs = useSortable({ ids: draft.days.map((d) => d.key), onReorder: reorderDays, axis: "x" });
  const exerciseList = useSortable({ ids: day?.exercises.map((e) => e.key) ?? [], onReorder: reorderExercises, disabled: selecting });

  async function save(activate: boolean) {
    if (busy) return; // doppeltes Tippen legt keinen zweiten Plan an
    setBusy(true);
    setError(null);
    try {
      const res =
        mode.kind === "edit"
          ? await savePlanEdit({ ...plain, planId: mode.planId, expectedVersion: mode.expectedVersion })
          : await saveManualPlan(plain, activate);
      if (res.ok) {
        localStorage.removeItem(draftKey);
        if (mode.kind === "edit") router.push(mode.isActive ? "/training?updated=version" : `/training/plans/${mode.planId}?saved=edit`);
        else router.push(activate ? "/training?updated=manual" : `/training/plans/${res.planId}?saved=1`);
        return; // bleibt gesperrt bis zur Navigation
      }
      setError(res.message);
    } catch {
      setError("Keine Verbindung. Dein Entwurf bleibt auf diesem Gerät gespeichert.");
    }
    setBusy(false);
  }

  function discard() {
    localStorage.removeItem(draftKey);
    router.push(cancelHref);
  }

  const planned = result.days[di];
  const daySets = day?.exercises.reduce((n, e) => n + e.sets, 0) ?? 0;
  const load = useMemo(() => muscleLoad(day?.exercises.map((e) => ({ exerciseId: e.exerciseId, sets: e.sets })) ?? [], getExercise), [day]);
  // Planweite Muskelhinweise gebündelt („Nicht trainiert: Bizeps, Waden …“) statt einzeln.
  const dayIssues = bundleIssues(result.issues.filter((i) => i.dayIndex === undefined || i.dayIndex === di));

  return (
    <div className="pb-24">
      {/* Kopf: Abbrechen · Titel · Planüberblick */}
      <div className="sticky top-0 z-30 -mx-4 flex items-center gap-2 border-b border-border bg-bg/95 px-2 py-1.5 backdrop-blur md:mx-0">
        <button
          type="button"
          onClick={() => (dirty ? setCancelOpen(true) : router.push(cancelHref))}
          className="h-10 rounded-lg px-2 text-[15px] font-medium text-muted hover:text-text"
        >
          Abbrechen
        </button>
        <h1 className="min-w-0 flex-1 truncate text-center text-[16px] font-semibold">{mode.kind === "edit" ? "Plan bearbeiten" : "Neuer Plan"}</h1>
        <button
          type="button"
          onClick={() => setOverviewOpen(true)}
          aria-label="Planüberblick: Wochenvolumen und Prüfung"
          className="relative grid h-10 w-10 place-items-center rounded-lg text-muted hover:bg-surface hover:text-text"
        >
          <ChartNoAxesColumn className="h-5 w-5" />
          {errors.length + warnings.length ? (
            <span className={cn("absolute right-1.5 top-1.5 size-2 rounded-full", errors.length ? "bg-danger" : "bg-warning")} />
          ) : null}
        </button>
      </div>

      {restored && draftSource === "generator" ? (
        <Notice className="mt-3">Dein generierter Plan ist geladen. Passe ihn hier an – erst der Button unten legt ihn an.</Notice>
      ) : restored ? (
        <Notice className="mt-3">
          Dein letzter Entwurf wurde wiederhergestellt.{" "}
          <button
            type="button"
            className="underline"
            onClick={() => {
              setDraft(start);
              setCurrent(0);
              setRestored(false);
            }}
          >
            Neu beginnen
          </button>
        </Notice>
      ) : null}

      <label className="mt-3 flex items-center gap-2">
        <input
          aria-label="Name des Plans"
          value={draft.name}
          maxLength={80}
          onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))}
          placeholder="Name des Plans"
          className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-1 py-1 text-[24px] font-bold tracking-tight hover:border-border focus:border-primary focus:outline-none"
        />
        <Pencil className="h-4 w-4 shrink-0 text-muted" aria-hidden />
      </label>

      {/* Tage als Tabs: antippen wechselt, gedrückt halten und ziehen ordnet um */}
      <div className="-mx-4 mt-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:px-0">
        <div role="tablist" aria-label="Trainingstage" className="flex w-max gap-1.5">
          {draft.days.map((d, i) => (
            <div
              key={d.key}
              {...dayTabs.itemProps(d.key)}
              role="tab"
              tabIndex={0}
              aria-selected={i === di}
              aria-label={`Tag ${i + 1}: ${d.name || `Tag ${i + 1}`}`}
              onClick={() => {
                setCurrent(i);
                setOpenKey(null);
                setSelecting(false);
                setSelected(new Set());
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setCurrent(i);
                }
              }}
              className={cn(
                "flex h-11 min-w-16 cursor-pointer select-none flex-col items-center justify-center rounded-xl px-3 text-center transition-colors",
                i === di ? "bg-primary text-on-primary" : "bg-surface text-text hover:bg-surface-2",
              )}
            >
              <span className="max-w-32 truncate text-[13px] font-bold uppercase tracking-wide">{d.name || `Tag ${i + 1}`}</span>
              <span className={cn("text-[11px] tabular", i === di ? "text-on-primary/80" : "text-muted")}>
                {d.weekday !== null ? WEEKDAY_SHORT_DE[d.weekday] : "flexibel"} · {d.exercises.length} Üb.
              </span>
            </div>
          ))}
          <button
            type="button"
            onClick={addDay}
            disabled={draft.days.length >= MANUAL_LIMITS.maxDays}
            aria-label="Trainingstag hinzufügen"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-dashed border-border text-muted hover:text-text disabled:opacity-30"
          >
            <Plus className="h-5 w-5" />
          </button>
        </div>
      </div>

      {day ? (
        <section aria-label={`Trainingstag ${di + 1}`} className="mt-3 space-y-3">
          <div className="grid grid-cols-[minmax(0,1fr)_8.5rem_auto] gap-2">
            <Input
              aria-label={`Name von Tag ${di + 1}`}
              value={day.name}
              maxLength={40}
              onChange={(e) => setDay(di, (d) => ({ ...d, name: e.target.value }))}
              placeholder={`Tag ${di + 1}`}
            />
            <Select
              aria-label={`Wochentag von Tag ${di + 1}`}
              value={day.weekday ?? ""}
              onChange={(e) => setDay(di, (d) => ({ ...d, weekday: e.target.value === "" ? null : Number(e.target.value) }))}
            >
              <option value="">Flexibel</option>
              {WEEKDAY_LONG_DE.map((w, i) => (
                <option key={w} value={i} disabled={usedWeekdays.has(i) && day.weekday !== i}>
                  {w}
                </option>
              ))}
            </Select>
            <Menu label={`Aktionen für Tag ${di + 1}`}>
              {(close) => (
                <>
                  <MenuButton
                    disabled={draft.days.length >= MANUAL_LIMITS.maxDays}
                    onClick={() => {
                      close();
                      duplicateDay();
                    }}
                  >
                    <Copy className="h-4 w-4 text-muted" /> Tag duplizieren
                  </MenuButton>
                  <MenuButton
                    disabled={di === 0}
                    onClick={() => {
                      close();
                      moveDay(-1);
                    }}
                  >
                    <ArrowLeft className="h-4 w-4 text-muted" /> Nach vorne
                  </MenuButton>
                  <MenuButton
                    disabled={di === draft.days.length - 1}
                    onClick={() => {
                      close();
                      moveDay(1);
                    }}
                  >
                    <ArrowRight className="h-4 w-4 text-muted" /> Nach hinten
                  </MenuButton>
                  <MenuButton
                    danger
                    disabled={draft.days.length <= 1}
                    onClick={() => {
                      close();
                      if (day.exercises.length) setRemoveDayOpen(true);
                      else removeDay();
                    }}
                  >
                    <Trash2 className="h-4 w-4" /> Tag entfernen
                  </MenuButton>
                </>
              )}
            </Menu>
          </div>

          <div className="flex items-center justify-between gap-2">
            <p className="text-[13px] text-muted tabular">
              {countDe(day.exercises.length, "Übung", "Übungen")} · {countDe(daySets, "Satz", "Sätze")}
              {planned && planned.exercises.length ? ` · ca. ${Math.round(planned.estimatedMinutes / 5) * 5} min` : ""}
            </p>
            {day.exercises.length > 1 ? (
              <button
                type="button"
                onClick={() => {
                  setSelecting((s) => !s);
                  setSelected(new Set());
                  setOpenKey(null);
                }}
                aria-pressed={selecting}
                className={cn(
                  "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium",
                  selecting ? "bg-primary-soft text-primary" : "text-muted hover:bg-surface",
                )}
              >
                <ListChecks className="h-4 w-4" /> {selecting ? "Fertig" : "Auswählen"}
              </button>
            ) : null}
          </div>

          {day.exercises.length ? <MuscleMap compact levels={muscleLevels(load)} legend={rankedMuscles(load)} /> : null}

          {day.exercises.length === 0 ? (
            <p className="rounded-card bg-surface px-4 py-6 text-center text-sm text-muted">Noch keine Übungen an diesem Tag.</p>
          ) : null}
          <ol className="space-y-2">
            {day.exercises.map((e, ei) => (
              <ExerciseCard
                key={e.key}
                sortable={exerciseList.itemProps(e.key)}
                e={e}
                superset={labels[ei]}
                first={ei === 0}
                last={ei === day.exercises.length - 1}
                open={openKey === e.key}
                focusField={focusField}
                selecting={selecting}
                selected={selected.has(e.key)}
                onSelect={() =>
                  setSelected((s) => {
                    const n = new Set(s);
                    if (n.has(e.key)) n.delete(e.key);
                    else n.add(e.key);
                    return n;
                  })
                }
                onOpen={(field) => {
                  setFocusField(field);
                  setOpenKey((k) => (k === e.key && field === "toggle" ? null : e.key));
                }}
                onChange={(patch) => setEx(e.key, patch)}
                onMove={(dir) => moveEx(e.key, dir)}
                onRemove={() => removeEx(new Set([e.key]))}
                onDuplicate={() => duplicateEx(e.key)}
                onSuperset={() => toggleSuperset(e.key)}
                onReplace={() => setReplacing(e.key)}
              />
            ))}
          </ol>
          <Button
            variant="secondary"
            className="w-full"
            disabled={day.exercises.length >= MANUAL_LIMITS.maxExercisesPerDay}
            onClick={() => setPicker(true)}
            aria-label={`Übung zu Tag ${di + 1} hinzufügen`}
          >
            <Plus className="h-4 w-4" /> Übung hinzufügen
          </Button>

          {dayIssues.length ? (
            <ul className="space-y-2">
              {dayIssues
                .sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "error" ? -1 : 1))
                .map((i) => (
                  <li key={i.code + i.message}>
                    <Notice tone={i.severity === "error" ? "danger" : "warning"}>{i.message}</Notice>
                  </li>
                ))}
            </ul>
          ) : null}
          {errors.some((i) => i.dayIndex !== undefined && i.dayIndex !== di) ? (
            <Notice tone="danger">Ein anderer Tag braucht noch eine Korrektur (Tab mit Fehler prüfen oder Planüberblick öffnen).</Notice>
          ) : null}
        </section>
      ) : null}

      {/* Speichern fest unten (über der Navigation); im Auswahlmodus die Aktionen für die Auswahl */}
      <div className="fixed inset-x-0 bottom-[calc(var(--nav-h)+env(safe-area-inset-bottom))] z-30 border-t border-border bg-surface/95 backdrop-blur md:bottom-0 md:left-60">
        <div className="mx-auto max-w-2xl px-4 py-2.5">
          {error ? (
            <Notice tone="danger" className="mb-2">
              {error}
            </Notice>
          ) : null}
          {selecting ? (
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 text-[14px] text-muted tabular">{selected.size} ausgewählt</span>
              <Button variant="secondary" disabled={!selected.size} onClick={() => setBulkOpen(true)}>
                Ändern
              </Button>
              <Button
                variant="danger"
                disabled={!selected.size}
                onClick={() => {
                  removeEx(selected);
                  setSelected(new Set());
                  setSelecting(false);
                }}
              >
                Entfernen
              </Button>
            </div>
          ) : mode.kind === "edit" ? (
            <Button
              size="lg"
              variant={dirty ? "primary" : "secondary"}
              className="w-full"
              disabled={busy || errors.length > 0 || !dirty}
              onClick={() => save(false)}
            >
              {busy ? "Wird gespeichert …" : dirty ? "Änderungen speichern" : "Keine Änderungen"}
            </Button>
          ) : (
            <div className="flex gap-2">
              <Button size="lg" variant="secondary" className="flex-1 px-3" disabled={busy || errors.length > 0} onClick={() => save(false)}>
                Nur speichern
              </Button>
              <Button size="lg" className="flex-[1.6] px-3" disabled={busy || errors.length > 0} onClick={() => save(true)}>
                {busy ? "Wird gespeichert …" : "Speichern und aktivieren"}
              </Button>
            </div>
          )}
        </div>
      </div>

      <ExercisePicker
        open={picker}
        onClose={() => setPicker(false)}
        title="Übungen hinzufügen"
        onPick={() => undefined}
        onPickMany={(ids) => {
          setPicker(false);
          setDay(di, (d) => ({
            ...d,
            exercises: [...d.exercises, ...ids.map((id) => ({ exerciseId: id, ...defaultPrescription(id), key: newId() }))].slice(
              0,
              MANUAL_LIMITS.maxExercisesPerDay,
            ),
          }));
        }}
      />
      <ExercisePicker
        open={replacing !== null}
        onClose={() => setReplacing(null)}
        title="Übung ersetzen"
        replacing={replacing ? (day?.exercises.find((e) => e.key === replacing)?.exerciseId ?? null) : null}
        onPick={(id) => {
          const key = replacing;
          setReplacing(null);
          // Satz- und Wiederholungsvorgaben bleiben, nur die Übung wechselt.
          if (key) setEx(key, { exerciseId: id });
        }}
      />
      <BulkSheet
        open={bulkOpen}
        count={selected.size}
        onClose={() => setBulkOpen(false)}
        onApply={(patch) => {
          setDay(di, (d) => ({ ...d, exercises: d.exercises.map((e) => (selected.has(e.key) ? applyBulk(e, patch) : e)) }));
          setBulkOpen(false);
          setSelecting(false);
          setSelected(new Set());
        }}
      />
      <Sheet open={cancelOpen} onClose={() => setCancelOpen(false)} title="Änderungen verwerfen?">
        <p className="text-[15px]">Deine Änderungen an diesem Plan gehen verloren. Der gespeicherte Plan bleibt, wie er war.</p>
        <div className="mt-4 grid gap-2">
          <Button size="lg" variant="danger" onClick={discard}>
            Verwerfen
          </Button>
          <Button size="lg" variant="ghost" onClick={() => setCancelOpen(false)}>
            Weiter bearbeiten
          </Button>
        </div>
      </Sheet>
      <Sheet open={removeDayOpen} onClose={() => setRemoveDayOpen(false)} title="Tag entfernen?">
        <p className="text-[15px]">
          „{day?.name || `Tag ${di + 1}`}“ mit {countDe(day?.exercises.length ?? 0, "Übung", "Übungen")} wird aus dem Entwurf entfernt. Erst „Speichern“ ändert
          den Plan.
        </p>
        <div className="mt-4 grid gap-2">
          <Button size="lg" variant="danger" onClick={removeDay}>
            Tag entfernen
          </Button>
          <Button size="lg" variant="ghost" onClick={() => setRemoveDayOpen(false)}>
            Behalten
          </Button>
        </div>
      </Sheet>
      <Sheet open={overviewOpen} onClose={() => setOverviewOpen(false)} title="Planüberblick">
        <div className="space-y-4">
          {errors.length === 0 && warnings.length === 0 ? (
            <p className="text-sm text-muted">
              {plain.days.some((d) => d.exercises.length) ? "Keine Auffälligkeiten." : "Füge Übungen hinzu, dann prüft Spotter Volumen, Dauer und Ausstattung."}
            </p>
          ) : (
            <ul className="space-y-2">
              {bundleIssues([...errors, ...warnings]).map((i) => (
                <li key={i.code + i.message}>
                  <Notice tone={i.severity === "error" ? "danger" : "warning"}>{i.message}</Notice>
                </li>
              ))}
            </ul>
          )}
          <div>
            <p className="text-[15px] font-semibold">Wochenvolumen</p>
            <p className="mb-2 text-[13px] text-muted">
              {countDe(
                plain.days.reduce((s, d) => s + d.exercises.reduce((t, e) => t + e.sets, 0), 0),
                "Arbeitssatz",
                "Arbeitssätze",
              )}{" "}
              pro Woche. Als Hauptmuskel zählt ein Satz voll, als Hilfsmuskel halb, daher ist die Summe größer.
            </p>
            <ul className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
              {result.volume
                .filter((v) => PLANNED_MUSCLES.includes(v.muscle))
                .map((v) => (
                  <li key={v.muscle} className="flex justify-between">
                    <span className={cn(v.effectiveSets === 0 && "text-muted")}>{MUSCLE_LABELS_DE[v.muscle]}</span>
                    <span className="tabular text-muted">{formatNumberDe(v.effectiveSets, Number.isInteger(v.effectiveSets) ? 0 : 1)}</span>
                  </li>
                ))}
            </ul>
          </div>
          <p className="text-[12px] text-muted">
            {mode.kind === "edit"
              ? "Änderungen gelten ab dem nächsten Training. Abgeschlossene Trainings und Rekorde bleiben unverändert."
              : "„Nur speichern“ legt den Plan unter „Meine Pläne“ ab, dein aktiver Plan bleibt unverändert."}
          </p>
        </div>
      </Sheet>
    </div>
  );
}

type EditorField = "sets" | "reps" | "rir" | "rest" | "toggle";

/**
 * Übung im Editor: Bild, Name, Gerät und antippbare Werte (Sätze, Wiederholungen, RIR, Pause).
 * Antippen öffnet darunter einen kompakten Editor mit dem gewählten Feld im Fokus.
 * Am Griff links (oder lang drücken) lässt sich die Übung verschieben.
 */
function ExerciseCard({
  sortable,
  e,
  superset,
  first,
  last,
  open,
  focusField,
  selecting,
  selected,
  onSelect,
  onOpen,
  onChange,
  onMove,
  onRemove,
  onDuplicate,
  onSuperset,
  onReplace,
}: {
  sortable: ReturnType<ReturnType<typeof useSortable>["itemProps"]>;
  e: EdExercise;
  superset: string | null;
  first: boolean;
  last: boolean;
  open: boolean;
  focusField: EditorField;
  selecting: boolean;
  selected: boolean;
  onSelect: () => void;
  onOpen: (field: EditorField) => void;
  onChange: (patch: Partial<ManualExercise>) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
  onDuplicate: () => void;
  onSuperset: () => void;
  onReplace: () => void;
}) {
  const ex = getExercise(e.exerciseId);
  const label = ex?.nameDe ?? e.exerciseId;
  const linked = Boolean(e.supersetGroup);
  const chip = "inline-flex h-9 items-center rounded-lg bg-surface-2 px-2 text-[13px] font-medium tabular hover:bg-border";
  return (
    <li {...sortable} className={cn("rounded-xl bg-surface", superset && "border-l-4 border-primary", selected && "ring-2 ring-primary")}>
      <div className="flex items-center gap-2 py-2 pl-1 pr-2">
        {selecting ? (
          <button
            type="button"
            role="checkbox"
            aria-checked={selected}
            aria-label={`${label} auswählen`}
            onClick={onSelect}
            className={cn(
              "ml-1 grid size-7 shrink-0 place-items-center rounded-md border-2",
              selected ? "border-primary bg-primary text-on-primary" : "border-border",
            )}
          >
            {selected ? "✓" : null}
          </button>
        ) : (
          <span data-drag-handle aria-hidden className="grid h-10 w-7 shrink-0 cursor-grab touch-none place-items-center text-muted">
            <GripVertical className="h-5 w-5" />
          </span>
        )}
        <ExerciseThumb exercise={ex} size="xs" />
        <div className="min-w-0 flex-1" onClick={selecting ? onSelect : undefined}>
          {superset ? <p className="text-[12px] font-semibold text-primary">Supersatz {superset}</p> : null}
          <p className="truncate text-[15px] font-medium leading-snug">{label}</p>
          <p className="truncate text-[12px] text-muted">
            {equipmentLine(ex)}
            {e.setStyle === "dropset" ? " · Dropsatz" : ""}
            {e.notes ? ` · ${e.notes}` : ""}
          </p>
        </div>
        {selecting ? null : (
          <button
            type="button"
            aria-expanded={open}
            aria-label={open ? `Details zu ${label} schließen` : `Details zu ${label}`}
            onClick={() => onOpen("toggle")}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-text"
          >
            <ChevronDown className={cn("h-5 w-5 transition-transform", open && "rotate-180")} />
          </button>
        )}
      </div>
      {selecting ? null : (
        <div className="flex flex-wrap gap-1 px-2.5 pb-2.5">
          <button type="button" className={chip} onClick={() => onOpen("sets")} aria-label={`${label}: ${e.sets} Sätze ändern`}>
            {e.sets} {e.sets === 1 ? "Satz" : "Sätze"}
          </button>
          <button type="button" className={chip} onClick={() => onOpen("reps")} aria-label={`${label}: ${repsText(e)} Wiederholungen ändern`}>
            {repsText(e)} Wdh.
          </button>
          <button
            type="button"
            className={cn(chip, "text-muted")}
            onClick={() => onOpen("rir")}
            aria-label={`${label}: Ziel-RIR ${formatNumberDe(e.targetRir, 1)} ändern`}
            title={`RIR ${formatNumberDe(e.targetRir, Number.isInteger(e.targetRir) ? 0 : 1)}: ${rirText(e.targetRir)}`}
          >
            {rirShort(e.targetRir)}
          </button>
          <button
            type="button"
            className={cn(chip, "gap-1 text-muted")}
            onClick={() => onOpen("rest")}
            aria-label={`${label}: Pause ${restText(e.restSeconds)} ändern`}
          >
            <Timer className="h-3.5 w-3.5" aria-hidden /> {restText(e.restSeconds)}
          </button>
          {e.warmupSets ? <span className={cn(chip, "pointer-events-none bg-transparent px-1 text-muted")}>+{e.warmupSets} Aufw.</span> : null}
        </div>
      )}
      {open && !selecting ? (
        <ExerciseEditor
          e={e}
          label={label}
          focus={focusField}
          first={first}
          last={last}
          linked={linked}
          onChange={onChange}
          onMove={onMove}
          onRemove={onRemove}
          onDuplicate={onDuplicate}
          onSuperset={onSuperset}
          onReplace={onReplace}
        />
      ) : null}
    </li>
  );
}

function ExerciseEditor({
  e,
  label,
  focus,
  first,
  last,
  linked,
  onChange,
  onMove,
  onRemove,
  onDuplicate,
  onSuperset,
  onReplace,
}: {
  e: ManualExercise;
  label: string;
  focus: EditorField;
  first: boolean;
  last: boolean;
  linked: boolean;
  onChange: (patch: Partial<ManualExercise>) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
  onDuplicate: () => void;
  onSuperset: () => void;
  onReplace: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Mit Maus/Tastatur springt der Cursor ins gewählte Feld; auf dem Handy öffnet sich keine Tastatur
    // ungefragt (Stepper reichen meist), das Feld ist dort nur hervorgehoben.
    const el = root.current?.querySelector<HTMLElement>(`[data-field="${focus}"]`);
    if (el && focus !== "toggle" && window.matchMedia("(pointer: fine)").matches) el.focus({ preventScroll: true });
    root.current?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [focus]);
  return (
    <div ref={root} data-no-drag data-focus={focus} className="plan-editor space-y-3 border-t border-border px-3 pb-3 pt-3">
      <div className="grid grid-cols-2 gap-x-3 gap-y-3">
        <Stepper
          title="Sätze"
          aria={`${label}: Sätze`}
          field="sets"
          value={e.sets}
          min={1}
          max={MANUAL_LIMITS.maxSets}
          less={`${label}: ein Satz weniger`}
          more={`${label}: ein Satz mehr`}
          onChange={(v) => onChange({ sets: v })}
        />
        <div>
          <span className="mb-1 block text-[12px] text-muted">Wiederholungen</span>
          <div className="flex items-center gap-1">
            <Num
              aria={`${label}: Wiederholungen von`}
              field="reps"
              value={e.repMin}
              min={1}
              max={MANUAL_LIMITS.maxReps}
              onChange={(v) => onChange({ repMin: v, repMax: Math.max(v, e.repMax) })}
              className="w-full"
            />
            <span className="text-muted">–</span>
            <Num
              aria={`${label}: Wiederholungen bis`}
              value={e.repMax}
              min={1}
              max={MANUAL_LIMITS.maxReps}
              onChange={(v) => onChange({ repMax: v })}
              className="w-full"
            />
          </div>
        </div>
        <Stepper
          title="Ziel-RIR"
          hint={rirText(e.targetRir)}
          aria={`${label}: Ziel-RIR`}
          field="rir"
          value={e.targetRir}
          min={0}
          max={5}
          step={0.5}
          less={`${label}: RIR weniger`}
          more={`${label}: RIR mehr`}
          onChange={(v) => onChange({ targetRir: v })}
        />
        <label className="block">
          <span className="mb-1 block text-[12px] text-muted">Pause</span>
          <select
            data-field="rest"
            aria-label={`${label}: Pause in Sekunden`}
            value={e.restSeconds}
            onChange={(ev) => onChange({ restSeconds: Number(ev.target.value) })}
            className="h-10 w-full rounded-lg border border-border bg-surface-2 px-2 text-[16px] tabular focus:border-primary focus:outline-none"
          >
            {[...new Set([...REST_OPTIONS, e.restSeconds])]
              .sort((a, b) => a - b)
              .map((s) => (
                <option key={s} value={s}>
                  {restText(s)}
                </option>
              ))}
          </select>
        </label>
      </div>
      {/* Seltener gebraucht: erst auf Wunsch (offen, wenn schon etwas davon gesetzt ist). */}
      <details className="group rounded-lg" open={Boolean(e.notes) || e.setStyle === "dropset" || undefined}>
        <summary className="flex min-h-10 cursor-pointer list-none items-center gap-1.5 text-[13px] font-medium text-muted [&::-webkit-details-marker]:hidden">
          <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden />
          Weitere Optionen
          <span className="font-normal">· Aufwärmen, Satzart, Notiz</span>
        </summary>
        <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-3">
          <Stepper
            title="Aufwärmsätze"
            aria={`${label}: Aufwärmsätze`}
            value={e.warmupSets}
            min={0}
            max={4}
            less={`${label}: ein Aufwärmsatz weniger`}
            more={`${label}: ein Aufwärmsatz mehr`}
            onChange={(v) => onChange({ warmupSets: v })}
          />
          <div>
            <span className="mb-1 block text-[12px] text-muted">Satzart</span>
            <div className="grid h-10 grid-cols-2 rounded-lg bg-surface-2 p-0.5 text-[13px] font-medium" role="group" aria-label={`${label}: Satzart`}>
              {(["straight", "dropset"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={(e.setStyle ?? "straight") === s}
                  onClick={() => onChange({ setStyle: s })}
                  className={cn("rounded-md", (e.setStyle ?? "straight") === s ? "bg-surface text-text shadow" : "text-muted")}
                >
                  {s === "straight" ? "Normal" : "Dropsatz"}
                </button>
              ))}
            </div>
          </div>
        </div>
        <label className="mt-3 block">
          <span className="mb-1 block text-[12px] text-muted">Notiz</span>
          <input
            aria-label={`${label}: Notiz`}
            value={e.notes ?? ""}
            maxLength={500}
            onChange={(ev) => onChange({ notes: ev.target.value || null })}
            placeholder="z. B. Sitzhöhe 4"
            className="h-10 w-full rounded-lg border border-border bg-surface-2 px-2 text-[16px] focus:border-primary focus:outline-none"
          />
        </label>
      </details>
      <div className="flex flex-wrap gap-1.5">
        <RowAction onClick={onReplace}>
          <Replace className="h-4 w-4" /> Ersetzen
        </RowAction>
        <RowAction onClick={onDuplicate} label={`${label} duplizieren`}>
          <CopyPlus className="h-4 w-4" /> Duplizieren
        </RowAction>
        <RowAction
          onClick={onSuperset}
          disabled={!linked && last}
          label={linked ? `${label} aus dem Supersatz lösen` : `${label} mit nächster Übung als Supersatz`}
        >
          {linked ? <Unlink className="h-4 w-4" /> : <Link2 className="h-4 w-4" />} {linked ? "Supersatz lösen" : "Supersatz"}
        </RowAction>
        <RowAction onClick={() => onMove(-1)} disabled={first} label={`${label} nach oben`}>
          <ArrowUp className="h-4 w-4" />
        </RowAction>
        <RowAction onClick={() => onMove(1)} disabled={last} label={`${label} nach unten`}>
          <ArrowDown className="h-4 w-4" />
        </RowAction>
        <RowAction onClick={onRemove} label={`${label} entfernen`} danger>
          <Trash2 className="h-4 w-4" /> Entfernen
        </RowAction>
      </div>
    </div>
  );
}

/** Mehrere Übungen auf einmal ändern: leere Felder bleiben, wie sie sind. */
function BulkSheet({ open, count, onClose, onApply }: { open: boolean; count: number; onClose: () => void; onApply: (p: BulkPatch) => void }) {
  const [v, setV] = useState({ sets: "", repMin: "", repMax: "", targetRir: "", restSeconds: "" });
  const num = (s: string, min: number, max: number) => {
    const n = Number(s.replace(",", "."));
    return s.trim() === "" || !Number.isFinite(n) ? undefined : Math.min(max, Math.max(min, n));
  };
  const field = (key: keyof typeof v, title: string) => (
    <label className="block">
      <span className="mb-1 block text-[12px] text-muted">{title}</span>
      <input
        inputMode="decimal"
        aria-label={`Für alle: ${title}`}
        value={v[key]}
        placeholder="unverändert"
        onChange={(ev) => setV((p) => ({ ...p, [key]: ev.target.value }))}
        className="h-10 w-full rounded-lg border border-border bg-surface-2 px-2 text-[16px] tabular placeholder:text-[13px] focus:border-primary focus:outline-none"
      />
    </label>
  );
  return (
    <Sheet open={open} onClose={onClose} title={`${countDe(count, "Übung", "Übungen")} ändern`}>
      <div className="grid grid-cols-2 gap-3">
        {field("sets", "Sätze")}
        {field("targetRir", "Ziel-RIR (Wdh. übrig)")}
        {field("repMin", "Wdh. von")}
        {field("repMax", "Wdh. bis")}
        {field("restSeconds", "Pause (Sekunden)")}
      </div>
      <Button
        size="lg"
        className="mt-4 w-full"
        onClick={() => {
          const sets = num(v.sets, 1, MANUAL_LIMITS.maxSets);
          const rir = num(v.targetRir, 0, 5);
          const repMin = num(v.repMin, 1, MANUAL_LIMITS.maxReps);
          const repMax = num(v.repMax, 1, MANUAL_LIMITS.maxReps);
          const rest = num(v.restSeconds, 0, 600);
          onApply({
            sets: sets === undefined ? undefined : Math.round(sets),
            targetRir: rir === undefined ? undefined : Math.round(rir * 2) / 2,
            repMin: repMin === undefined ? undefined : Math.round(repMin),
            repMax: repMax === undefined ? undefined : Math.round(repMax),
            restSeconds: rest === undefined ? undefined : Math.round(rest),
          });
          setV({ sets: "", repMin: "", repMax: "", targetRir: "", restSeconds: "" });
        }}
      >
        Übernehmen
      </Button>
    </Sheet>
  );
}

function Stepper({
  title,
  hint,
  aria,
  field,
  value,
  min,
  max,
  step = 1,
  less,
  more,
  onChange,
}: {
  title: string;
  /** Kurze Erklärung unter dem Feld (z. B. was RIR bedeutet). */
  hint?: string;
  aria: string;
  field?: EditorField;
  value: number;
  min: number;
  max: number;
  step?: number;
  less: string;
  more: string;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <span className="mb-1 block text-[12px] text-muted">{title}</span>
      <div className="flex items-center gap-1">
        <StepBtn label={less} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>
          <Minus className="h-4 w-4" />
        </StepBtn>
        <Num aria={aria} field={field} value={value} min={min} max={max} decimal={step < 1} onChange={onChange} className="w-full min-w-0" />
        <StepBtn label={more} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>
          <Plus className="h-4 w-4" />
        </StepBtn>
      </div>
      {hint ? <span className="mt-1 block text-[12px] leading-snug text-muted">{hint}</span> : null}
    </div>
  );
}

/** „RIR 2“ verständlich für Einsteiger: Wiederholungen, die am Satzende noch gingen. */
function rirText(rir: number): string {
  if (rir <= 0) return "0 Wdh. übrig: bis kurz vor Schluss";
  return `${formatNumberDe(rir, Number.isInteger(rir) ? 0 : 1)} ${rir === 1 ? "Wiederholung" : "Wiederholungen"} übrig, wenn du aufhörst`;
}
function rirShort(rir: number): string {
  return `${formatNumberDe(rir, Number.isInteger(rir) ? 0 : 1)} Wdh. übrig`;
}

function StepBtn({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-surface-2 text-text hover:bg-border disabled:opacity-30"
    >
      {children}
    </button>
  );
}

function RowAction({
  onClick,
  disabled,
  label,
  danger,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  label?: string;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "inline-flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-2.5 text-[13px] font-medium hover:bg-border disabled:opacity-30",
        danger ? "text-danger" : "text-text",
      )}
    >
      {children}
    </button>
  );
}

function Num({
  aria,
  field,
  value,
  min,
  max,
  decimal,
  onChange,
  className,
}: {
  aria: string;
  field?: EditorField;
  value: number;
  min: number;
  max: number;
  decimal?: boolean;
  onChange: (v: number) => void;
  className?: string;
}) {
  const [text, setText] = useState<string | null>(null);
  return (
    <input
      aria-label={aria}
      data-field={field}
      inputMode={decimal ? "decimal" : "numeric"}
      value={text ?? formatNumberDe(value, decimal && !Number.isInteger(value) ? 1 : 0)}
      onFocus={(e) => {
        setText(String(value).replace(".", ","));
        e.target.select();
      }}
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value.replace(",", "."));
        if (e.target.value.trim() !== "" && Number.isFinite(n)) onChange(Math.min(max, Math.max(min, decimal ? Math.round(n * 2) / 2 : Math.round(n))));
      }}
      onBlur={() => setText(null)}
      className={cn(
        "h-10 rounded-lg border border-border bg-surface-2 px-1 text-center text-[16px] tabular focus:border-primary focus:outline-none",
        className,
      )}
    />
  );
}
