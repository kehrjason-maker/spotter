"use client";

import { ArrowDown, ArrowUp, ChevronDown, Copy, Link2, Minus, Plus, Replace, Trash2, Unlink } from "lucide-react";
import { Menu, MenuButton } from "@/components/ui/menu";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, SectionTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { ExercisePicker } from "@/components/workout/exercise-picker";
import { cn } from "@/lib/cn";
import { WEEKDAY_LONG_DE, countDe, formatDecimalDe, formatNumberDe } from "@/lib/dates";
import { getExercise } from "@/lib/domain/exercises/catalog";
import { useCustomExercises } from "@/lib/workout/custom-exercises";
import { MUSCLE_LABELS_DE, PLANNED_MUSCLES } from "@/lib/domain/muscles";
import { groupLabels, normalizeGroups, toggleGroup } from "@/lib/domain/training/supersets";
import { buildManualPlan, defaultPrescription, MANUAL_LIMITS, type ManualContext, type ManualDay, type ManualExercise } from "@/lib/domain/training/manual";
import { saveManualPlan, savePlanEdit } from "@/server/plan-actions";
import { ExerciseThumb } from "./exercise-thumb";

const DRAFT_KEY = "spotter-plan-draft-v1";
const newId = () => crypto.randomUUID();

interface Draft {
  name: string;
  days: ManualDay[];
}

export type BuilderMode = { kind: "new" } | { kind: "edit"; planId: string; expectedVersion: number; isActive: boolean };

export function PlanBuilder({ initial, ctx, mode, userId }: { initial: Draft; ctx: ManualContext; mode: BuilderMode; userId: string }) {
  useCustomExercises();
  // Entwürfe getrennt je Plan (Bearbeiten) bzw. für neue Pläne.
  const draftKey = mode.kind === "edit" ? `${DRAFT_KEY}:${userId}:${mode.planId}:${mode.expectedVersion}` : `${DRAFT_KEY}:${userId}`;
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(initial);
  const [restored, setRestored] = useState(false);
  const [pickerDay, setPickerDay] = useState<number | null>(null);
  const [replacing, setReplacing] = useState<{ di: number; ei: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Entwurf wiederherstellen (neue Pläne; beim Bearbeiten nur ein Entwurf derselben Planversion)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- einmalige Wiederherstellung nach Mount
        setDraft(JSON.parse(raw) as Draft);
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

  const result = useMemo(() => buildManualPlan(draft.days, ctx), [draft.days, ctx]);
  const errors = result.issues.filter((i) => i.severity === "error");
  const warnings = result.issues.filter((i) => i.severity === "warning");
  const totalExercises = draft.days.reduce((n, d) => n + d.exercises.length, 0);
  const labels = useMemo(() => draft.days.map((d) => groupLabels(d.exercises)), [draft.days]);
  const usedWeekdays = new Set(draft.days.map((d) => d.weekday).filter((w) => w !== null));

  const setDay = (i: number, fn: (d: ManualDay) => ManualDay) => setDraft((p) => ({ ...p, days: p.days.map((d, j) => (j === i ? fn(d) : d)) }));
  const setEx = (di: number, ei: number, patch: Partial<ManualExercise>) =>
    setDay(di, (d) => ({ ...d, exercises: d.exercises.map((e, j) => (j === ei ? { ...e, ...patch } : e)) }));
  const moveEx = (di: number, ei: number, dir: -1 | 1) =>
    setDay(di, (d) => {
      const j = ei + dir;
      if (j < 0 || j >= d.exercises.length) return d;
      const list = [...d.exercises];
      [list[ei], list[j]] = [list[j], list[ei]];
      return { ...d, exercises: normalizeGroups(list, newId) };
    });
  const removeEx = (di: number, ei: number) => setDay(di, (d) => ({ ...d, exercises: normalizeGroups(d.exercises.filter((_, j) => j !== ei), newId) }));
  const toggleSuperset = (di: number, ei: number) => setDay(di, (d) => ({ ...d, exercises: toggleGroup(d.exercises, ei, newId) }));
  const duplicateDay = (di: number) =>
    setDraft((p) => {
      // Kopie direkt dahinter, ohne festen Wochentag und ohne Fortführung; Supersätze bekommen neue Kennungen.
      const src = p.days[di];
      const ids = new Map<string, string>();
      const copy: ManualDay = {
        ...src,
        continuesDayId: null,
        name: `${src.name || `Tag ${di + 1}`} (Kopie)`.slice(0, 40),
        weekday: null,
        exercises: src.exercises.map((e) => ({
          ...e,
          supersetGroup: e.supersetGroup ? (ids.get(e.supersetGroup) ?? ids.set(e.supersetGroup, newId()).get(e.supersetGroup)!) : e.supersetGroup,
        })),
      };
      return { ...p, days: [...p.days.slice(0, di + 1), copy, ...p.days.slice(di + 1)] };
    });

  async function save(activate: boolean) {
    setBusy(true);
    setError(null);
    try {
      const res =
        mode.kind === "edit" ? await savePlanEdit({ ...draft, planId: mode.planId, expectedVersion: mode.expectedVersion }) : await saveManualPlan(draft, activate);
      if (res.ok) {
        localStorage.removeItem(draftKey);
        if (mode.kind === "edit") router.push(mode.isActive ? "/training?updated=version" : `/training/plans/${mode.planId}?saved=edit`);
        else router.push(activate ? "/training?updated=manual" : `/training/plans/${res.planId}?saved=1`);
      } else setError(res.message);
    } catch {
      setError("Keine Verbindung. Dein Entwurf bleibt auf diesem Gerät gespeichert.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {restored ? (
        <Notice>
          Dein letzter Entwurf wurde wiederhergestellt.{" "}
          <button
            type="button"
            className="underline"
            onClick={() => {
              setDraft(initial);
              setRestored(false);
            }}
          >
            Neu beginnen
          </button>
        </Notice>
      ) : null}
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">Name des Plans</span>
        <Input value={draft.name} maxLength={80} onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))} />
      </label>

      {draft.days.map((day, di) => {
        const planned = result.days[di];
        return (
          <Card key={di} aria-label={`Trainingstag ${di + 1}`}>
            <div className="mb-3 grid grid-cols-[1fr_auto] gap-2">
              <Input aria-label={`Name von Tag ${di + 1}`} value={day.name} maxLength={40} onChange={(e) => setDay(di, (d) => ({ ...d, name: e.target.value }))} placeholder={`Tag ${di + 1}`} />
              <Menu label={`Aktionen für Tag ${di + 1}`}>
                {(close) => (
                  <>
                    <MenuButton
                      disabled={draft.days.length >= 7}
                      onClick={() => {
                        close();
                        duplicateDay(di);
                      }}
                    >
                      <Copy className="h-4 w-4 text-muted" /> Tag duplizieren
                    </MenuButton>
                    <MenuButton
                      danger
                      onClick={() => {
                        close();
                        setDraft((p) => ({ ...p, days: p.days.filter((_, j) => j !== di) }));
                      }}
                    >
                      <Trash2 className="h-4 w-4" /> Tag entfernen
                    </MenuButton>
                  </>
                )}
              </Menu>
              <Select
                aria-label={`Wochentag von Tag ${di + 1}`}
                value={day.weekday ?? ""}
                onChange={(e) => setDay(di, (d) => ({ ...d, weekday: e.target.value === "" ? null : Number(e.target.value) }))}
                className="col-span-2"
              >
                <option value="">Flexibel (kein fester Wochentag)</option>
                {WEEKDAY_LONG_DE.map((w, i) => (
                  <option key={w} value={i} disabled={usedWeekdays.has(i) && day.weekday !== i}>
                    {w}
                  </option>
                ))}
              </Select>
            </div>

            {day.exercises.length === 0 ? <p className="mb-2 text-sm text-muted">Noch keine Übungen.</p> : null}
            <ol className="space-y-2">
              {day.exercises.map((e, ei) => (
                <ExerciseRow
                  key={`${e.exerciseId}-${ei}`}
                  e={e}
                  superset={labels[di][ei]}
                  first={ei === 0}
                  last={ei === day.exercises.length - 1}
                  onChange={(patch) => setEx(di, ei, patch)}
                  onMove={(dir) => moveEx(di, ei, dir)}
                  onRemove={() => removeEx(di, ei)}
                  onSuperset={() => toggleSuperset(di, ei)}
                  onReplace={() => setReplacing({ di, ei })}
                />
              ))}
            </ol>
            <div className="mt-3 flex items-center justify-between gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={day.exercises.length >= MANUAL_LIMITS.maxExercisesPerDay}
                onClick={() => setPickerDay(di)}
                aria-label={`Übung zu Tag ${di + 1} hinzufügen`}
              >
                <Plus className="h-4 w-4" /> Übung
              </Button>
              {planned && planned.exercises.length ? <span className="text-sm text-muted tabular">ca. {Math.round(planned.estimatedMinutes / 5) * 5} min</span> : null}
            </div>
          </Card>
        );
      })}

      <Button
        variant="secondary"
        className="w-full"
        disabled={draft.days.length >= MANUAL_LIMITS.maxDays}
        onClick={() => setDraft((p) => ({ ...p, days: [...p.days, { name: `Tag ${p.days.length + 1}`, weekday: null, exercises: [] }] }))}
      >
        <Plus className="h-4 w-4" /> Trainingstag hinzufügen
      </Button>

      {totalExercises === 0 ? (
        <Card>
          <SectionTitle>Prüfung</SectionTitle>
          <p className="text-sm text-muted">Füge deinem Trainingstag Übungen hinzu. Danach prüft Spotter hier Volumen, Dauer und Ausstattung.</p>
        </Card>
      ) : (
      <Card>
        <SectionTitle>Prüfung</SectionTitle>
        {errors.length === 0 && warnings.length === 0 ? <p className="text-sm text-muted">Keine Auffälligkeiten.</p> : null}
        <ul className="space-y-2">
          {errors.map((i) => (
            <li key={i.code + i.message}>
              <Notice tone="danger">{i.message}</Notice>
            </li>
          ))}
          {warnings.map((i) => (
            <li key={i.code + i.message}>
              <Notice tone="warning">{i.message}</Notice>
            </li>
          ))}
        </ul>
        <SectionTitle className="mt-4">Wochenvolumen</SectionTitle>
        <p className="mb-2 text-[13px] text-muted">
          {countDe(draft.days.reduce((s, d) => s + d.exercises.reduce((t, e) => t + e.sets, 0), 0), "Arbeitssatz", "Arbeitssätze")} pro Woche. Belastung je Muskel: als Hauptmuskel zählt ein Satz voll, als Hilfsmuskel halb – daher ist die Summe größer.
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
      </Card>
      )}

      {error ? <Notice tone="danger">{error}</Notice> : null}
      {mode.kind === "edit" ? (
        <>
          <Button size="lg" disabled={busy || errors.length > 0} onClick={() => save(false)}>
            {busy ? "Wird gespeichert …" : "Änderungen speichern"}
          </Button>
          <p className="text-center text-xs text-muted">Gilt ab dem nächsten Training. Abgeschlossene Trainings bleiben unverändert.</p>
        </>
      ) : (
        <>
          <Button size="lg" disabled={busy || errors.length > 0} onClick={() => save(true)}>
            {busy ? "Wird gespeichert …" : "Speichern und aktivieren"}
          </Button>
          <Button size="lg" variant="secondary" disabled={busy || errors.length > 0} onClick={() => save(false)}>
            Nur speichern
          </Button>
          <p className="text-center text-xs text-muted">„Nur speichern“ legt den Plan unter „Meine Pläne“ ab, dein aktiver Plan bleibt unverändert.</p>
        </>
      )}

      <ExercisePicker
        open={pickerDay !== null}
        onClose={() => setPickerDay(null)}
        title="Übungen hinzufügen"
        onPick={() => undefined}
        onPickMany={(ids) => {
          const di = pickerDay;
          setPickerDay(null);
          if (di === null) return;
          setDay(di, (d) => ({
            ...d,
            exercises: [...d.exercises, ...ids.map((id) => ({ exerciseId: id, ...defaultPrescription(id) }))].slice(0, MANUAL_LIMITS.maxExercisesPerDay),
          }));
        }}
      />
      <ExercisePicker
        open={replacing !== null}
        onClose={() => setReplacing(null)}
        title="Übung ersetzen"
        replacing={replacing ? draft.days[replacing.di]?.exercises[replacing.ei]?.exerciseId : null}
        onPick={(id) => {
          const r = replacing;
          setReplacing(null);
          // Satz- und Wiederholungsvorgaben bleiben, nur die Übung wechselt.
          if (r) setEx(r.di, r.ei, { exerciseId: id });
        }}
      />
    </div>
  );
}

/**
 * Übung im Editor: standardmäßig nur Name, Sätze (−/+) und Wiederholungsbereich.
 * RIR, Pause, Aufwärmsätze, Supersatz, Verschieben, Ersetzen, Entfernen und Notiz erst nach dem Aufklappen.
 */
function ExerciseRow({
  e,
  superset,
  first,
  last,
  onChange,
  onMove,
  onRemove,
  onSuperset,
  onReplace,
}: {
  e: ManualExercise;
  superset: string | null;
  first: boolean;
  last: boolean;
  onChange: (patch: Partial<ManualExercise>) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
  onSuperset: () => void;
  onReplace: () => void;
}) {
  const [open, setOpen] = useState(false);
  const label = getExercise(e.exerciseId)?.nameDe ?? e.exerciseId;
  const linked = Boolean(e.supersetGroup);
  const extras = [
    `RIR ${formatNumberDe(e.targetRir)}`,
    e.restSeconds >= 120 ? `${formatDecimalDe(e.restSeconds / 60, 1)} min Pause` : `${e.restSeconds} s Pause`,
    e.warmupSets ? `${e.warmupSets} Aufwärmsatz${e.warmupSets === 1 ? "" : "e"}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <li className={cn("rounded-xl bg-surface-2", superset && "border-l-4 border-primary")}>
      <div className="flex items-start gap-2.5 px-3 pt-2.5">
        <ExerciseThumb exercise={getExercise(e.exerciseId)} size="xs" className="mt-0.5 bg-surface" />
        <div className="min-w-0 flex-1">
          {superset ? <p className="text-[12px] font-semibold text-primary">Supersatz {superset}</p> : null}
          <p className="text-[15px] font-medium leading-snug">{label}</p>
          {!open ? <p className="text-[12px] text-muted tabular">{extras}</p> : null}
        </div>
        <button
          type="button"
          aria-expanded={open}
          aria-label={open ? `Details zu ${label} schließen` : `Details zu ${label}`}
          onClick={() => setOpen((o) => !o)}
          className="-mr-1 grid h-10 w-10 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface hover:text-text"
        >
          <ChevronDown className={cn("h-5 w-5 transition-transform", open && "rotate-180")} />
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 pb-3 pt-1.5">
        <div className="flex items-center gap-1" role="group" aria-label={`${label}: Satzanzahl`}>
          <StepBtn label={`${label}: ein Satz weniger`} disabled={e.sets <= 1} onClick={() => onChange({ sets: e.sets - 1 })}>
            <Minus className="h-4 w-4" />
          </StepBtn>
          <Num aria={`${label}: Sätze`} value={e.sets} min={1} max={MANUAL_LIMITS.maxSets} onChange={(v) => onChange({ sets: v })} className="w-11" />
          <StepBtn label={`${label}: ein Satz mehr`} disabled={e.sets >= MANUAL_LIMITS.maxSets} onClick={() => onChange({ sets: e.sets + 1 })}>
            <Plus className="h-4 w-4" />
          </StepBtn>
          <span className="ml-1 text-[13px] text-muted">Sätze</span>
        </div>
        <div className="flex items-center gap-1">
          <Num aria={`${label}: Wiederholungen von`} value={e.repMin} min={1} max={MANUAL_LIMITS.maxReps} onChange={(v) => onChange({ repMin: v })} className="w-12" />
          <span className="text-muted">–</span>
          <Num aria={`${label}: Wiederholungen bis`} value={e.repMax} min={1} max={MANUAL_LIMITS.maxReps} onChange={(v) => onChange({ repMax: v })} className="w-12" />
          <span className="ml-1 text-[13px] text-muted">Wdh.</span>
        </div>
      </div>
      {open ? (
        <div className="space-y-3 border-t border-border px-3 pb-3 pt-3">
          <div className="grid grid-cols-3 gap-2">
            <LabeledNum label="Ziel-RIR" aria={`${label}: Ziel-RIR`} value={e.targetRir} min={0} max={5} decimal onChange={(v) => onChange({ targetRir: v })} />
            <LabeledNum label="Pause (s)" aria={`${label}: Pause in Sekunden`} value={e.restSeconds} min={0} max={600} onChange={(v) => onChange({ restSeconds: v })} />
            <LabeledNum label="Aufwärmsätze" aria={`${label}: Aufwärmsätze`} value={e.warmupSets} min={0} max={4} onChange={(v) => onChange({ warmupSets: v })} />
          </div>
          <label className="block">
            <span className="mb-1 block text-[12px] text-muted">Notiz</span>
            <input
              aria-label={`${label}: Notiz`}
              value={e.notes ?? ""}
              maxLength={500}
              onChange={(ev) => onChange({ notes: ev.target.value || null })}
              placeholder="z. B. Sitzhöhe 4"
              className="h-10 w-full rounded-lg border border-border bg-surface px-2 text-[16px] focus:border-primary focus:outline-none"
            />
          </label>
          <div className="flex flex-wrap gap-1.5">
            <RowAction onClick={onReplace}>
              <Replace className="h-4 w-4" /> Ersetzen
            </RowAction>
            <RowAction onClick={onSuperset} disabled={!linked && last} label={linked ? `${label} aus dem Supersatz lösen` : `${label} mit nächster Übung als Supersatz`}>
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
      ) : null}
    </li>
  );
}

function StepBtn({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} disabled={disabled} className="grid h-10 w-10 place-items-center rounded-lg bg-surface text-text hover:bg-border disabled:opacity-30">
      {children}
    </button>
  );
}

function RowAction({ onClick, disabled, label, danger, children }: { onClick: () => void; disabled?: boolean; label?: string; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className={cn("inline-flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-lg bg-surface px-2.5 text-[13px] font-medium hover:bg-border disabled:opacity-30", danger ? "text-danger" : "text-text")}
    >
      {children}
    </button>
  );
}

function LabeledNum(props: { label: string; aria: string; value: number; min: number; max: number; decimal?: boolean; onChange: (v: number) => void }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12px] text-muted">{props.label}</span>
      <Num {...props} className="w-full" />
    </label>
  );
}

function Num({ aria, value, min, max, decimal, onChange, className }: { aria: string; value: number; min: number; max: number; decimal?: boolean; onChange: (v: number) => void; className?: string }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <input
      aria-label={aria}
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
      className={cn("h-10 rounded-lg border border-border bg-surface px-1 text-center text-[16px] tabular focus:border-primary focus:outline-none", className)}
    />
  );
}
