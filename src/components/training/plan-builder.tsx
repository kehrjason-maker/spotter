"use client";

import { ArrowDown, ArrowUp, Copy, Link2, Plus, Trash2, Unlink } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, SectionTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { ExercisePicker } from "@/components/workout/exercise-picker";
import { cn } from "@/lib/cn";
import { WEEKDAY_LONG_DE, formatNumberDe } from "@/lib/dates";
import { getExercise } from "@/lib/domain/exercises/catalog";
import { useCustomExercises } from "@/lib/workout/custom-exercises";
import { MUSCLE_LABELS_DE, PLANNED_MUSCLES } from "@/lib/domain/muscles";
import { groupLabels, normalizeGroups, toggleGroup } from "@/lib/domain/training/supersets";
import { buildManualPlan, defaultPrescription, MANUAL_LIMITS, type ManualContext, type ManualDay, type ManualExercise } from "@/lib/domain/training/manual";
import { saveManualPlan } from "@/server/plan-actions";

const DRAFT_KEY = "spotter-plan-draft-v1";
const newId = () => crypto.randomUUID();

interface Draft {
  name: string;
  days: ManualDay[];
}

export function PlanBuilder({ initial, ctx, fromActive, userId }: { initial: Draft; ctx: ManualContext; fromActive: boolean; userId: string }) {
  useCustomExercises();
  const draftKey = `${DRAFT_KEY}:${userId}`;
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(initial);
  const [restored, setRestored] = useState(false);
  const [pickerDay, setPickerDay] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Entwurf wiederherstellen (nur für neue Pläne, nicht beim Übernehmen des aktiven Plans)
  useEffect(() => {
    if (fromActive) return;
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
  }, [fromActive, draftKey]);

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

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const res = await saveManualPlan(draft);
      if (res.ok) {
        localStorage.removeItem(draftKey);
        router.push("/training?updated=manual");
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
            <div className="mb-3 grid grid-cols-[1fr_auto_auto] gap-2">
              <Input aria-label={`Name von Tag ${di + 1}`} value={day.name} maxLength={40} onChange={(e) => setDay(di, (d) => ({ ...d, name: e.target.value }))} placeholder={`Tag ${di + 1}`} />
              <button
                type="button"
                aria-label={`Tag ${di + 1} duplizieren`}
                title="Tag duplizieren"
                disabled={draft.days.length >= 7}
                onClick={() =>
                  setDraft((p) => {
                    // Kopie direkt dahinter, ohne festen Wochentag; Supersätze bekommen neue Kennungen.
                    const src = p.days[di];
                    const ids = new Map<string, string>();
                    const copy: ManualDay = {
                      ...src,
                      name: `${src.name || `Tag ${di + 1}`} (Kopie)`.slice(0, 40),
                      weekday: null,
                      exercises: src.exercises.map((e) => ({
                        ...e,
                        supersetGroup: e.supersetGroup ? (ids.get(e.supersetGroup) ?? ids.set(e.supersetGroup, newId()).get(e.supersetGroup)!) : e.supersetGroup,
                      })),
                    };
                    return { ...p, days: [...p.days.slice(0, di + 1), copy, ...p.days.slice(di + 1)] };
                  })
                }
                className="grid h-11 w-11 place-items-center rounded-xl text-muted hover:bg-surface-2 hover:text-text disabled:opacity-40"
              >
                <Copy className="h-5 w-5" />
              </button>
              <button
                type="button"
                aria-label={`Tag ${di + 1} entfernen`}
                onClick={() => setDraft((p) => ({ ...p, days: p.days.filter((_, j) => j !== di) }))}
                className="grid h-11 w-11 place-items-center rounded-xl text-muted hover:bg-surface-2 hover:text-danger"
              >
                <Trash2 className="h-5 w-5" />
              </button>
              <Select
                aria-label={`Wochentag von Tag ${di + 1}`}
                value={day.weekday ?? ""}
                onChange={(e) => setDay(di, (d) => ({ ...d, weekday: e.target.value === "" ? null : Number(e.target.value) }))}
                className="col-span-3"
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
            <ol className="space-y-3">
              {day.exercises.map((e, ei) => {
                const info = getExercise(e.exerciseId);
                const label = info?.nameDe ?? e.exerciseId;
                const ss = labels[di][ei];
                const linked = Boolean(e.supersetGroup);
                return (
                  <li key={`${e.exerciseId}-${ei}`} className={cn("rounded-xl bg-surface-2 p-3", ss && "border-l-4 border-primary")}>
                    {ss ? <p className="text-[12px] font-semibold text-primary">Supersatz {ss}</p> : null}
                    <div className="flex items-start gap-1">
                      <p className="min-w-0 flex-1 text-[15px] font-medium">{label}</p>
                      <IconBtn
                        label={linked ? `${label} aus dem Supersatz lösen` : `${label} mit nächster Übung als Supersatz`}
                        disabled={!linked && ei === day.exercises.length - 1}
                        onClick={() => toggleSuperset(di, ei)}
                      >
                        {linked ? <Unlink className="h-4 w-4" /> : <Link2 className="h-4 w-4" />}
                      </IconBtn>
                      <IconBtn label={`${label} nach oben`} disabled={ei === 0} onClick={() => moveEx(di, ei, -1)}>
                        <ArrowUp className="h-4 w-4" />
                      </IconBtn>
                      <IconBtn label={`${label} nach unten`} disabled={ei === day.exercises.length - 1} onClick={() => moveEx(di, ei, 1)}>
                        <ArrowDown className="h-4 w-4" />
                      </IconBtn>
                      <IconBtn label={`${label} entfernen`} onClick={() => removeEx(di, ei)}>
                        <Trash2 className="h-4 w-4" />
                      </IconBtn>
                    </div>
                    <div className="mt-2 grid grid-cols-5 gap-2">
                      <Num label="Sätze" aria={`${label}: Sätze`} value={e.sets} min={1} max={MANUAL_LIMITS.maxSets} onChange={(v) => setEx(di, ei, { sets: v })} />
                      <Num label="Wdh. von" aria={`${label}: Wiederholungen von`} value={e.repMin} min={1} max={MANUAL_LIMITS.maxReps} onChange={(v) => setEx(di, ei, { repMin: v })} />
                      <Num label="bis" aria={`${label}: Wiederholungen bis`} value={e.repMax} min={1} max={MANUAL_LIMITS.maxReps} onChange={(v) => setEx(di, ei, { repMax: v })} />
                      <Num label="RIR" aria={`${label}: Ziel-RIR`} value={e.targetRir} min={0} max={5} onChange={(v) => setEx(di, ei, { targetRir: v })} />
                      <Num label="Pause s" aria={`${label}: Pause in Sekunden`} value={e.restSeconds} min={0} max={600} step={15} onChange={(v) => setEx(di, ei, { restSeconds: v })} />
                    </div>
                  </li>
                );
              })}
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
        <SectionTitle className="mt-4">Wochenvolumen (effektive Sätze)</SectionTitle>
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

      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Button size="lg" disabled={busy || errors.length > 0} onClick={save}>
        {busy ? "Wird gespeichert …" : "Plan speichern und aktivieren"}
      </Button>
      <p className="text-center text-xs text-muted">Dein bisheriger Plan und alle Trainings bleiben in der Historie erhalten.</p>

      <ExercisePicker
        open={pickerDay !== null}
        onClose={() => setPickerDay(null)}
        title="Übung hinzufügen"
        onPick={(id) => {
          const di = pickerDay;
          setPickerDay(null);
          if (di === null) return;
          setDay(di, (d) => ({ ...d, exercises: [...d.exercises, { exerciseId: id, ...defaultPrescription(id) }] }));
        }}
      />
    </div>
  );
}

function IconBtn({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} disabled={disabled} className="grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-surface hover:text-text disabled:opacity-30">
      {children}
    </button>
  );
}

function Num({ label, aria, value, min, max, step = 1, onChange }: { label: string; aria: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <label className="block">
      <span className="mb-1 block text-[12px] text-muted">{label}</span>
      <input
        aria-label={aria}
        inputMode="numeric"
        value={text ?? String(value)}
        onFocus={() => setText(String(value))}
        onChange={(e) => {
          setText(e.target.value);
          const n = Number(e.target.value.replace(",", "."));
          if (e.target.value.trim() !== "" && Number.isFinite(n)) onChange(Math.min(max, Math.max(min, step === 1 && label !== "RIR" ? Math.round(n) : n)));
        }}
        onBlur={() => setText(null)}
        className="h-10 w-full rounded-lg border border-border bg-surface px-1 text-center text-[16px] tabular focus:border-primary focus:outline-none"
      />
    </label>
  );
}
