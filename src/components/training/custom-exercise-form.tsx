"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { ChipGroup, Segmented } from "@/components/ui/choice";
import { Field, Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { CUSTOM_PATTERNS } from "@/lib/domain/exercises/custom";
import { EQUIPMENT, EQUIPMENT_LABELS_DE, type Equipment, type Exercise, type MovementPattern } from "@/lib/domain/exercises/types";
import { MUSCLES, MUSCLE_LABELS_DE, type Muscle } from "@/lib/domain/muscles";
import { refreshCustomExercises } from "@/lib/workout/custom-exercises";
import { createCustomExercise, updateCustomExercise } from "@/server/custom-exercise-actions";

type LoadMode = "load" | "assisted" | "time";

/** Anlegen oder Bearbeiten einer eigenen Übung. Nach dem Speichern steht sie sofort in Suche und Training bereit. */
export function CustomExerciseForm({
  initialName = "",
  initial,
  existing,
  onSaved,
  onCancel,
}: {
  initialName?: string;
  /** Vorbelegung (z. B. aus dem Plan-Import); wird vor dem Speichern angezeigt. */
  initial?: Partial<Pick<Exercise, "primary" | "equipment" | "pattern" | "unilateral">>;
  existing?: Exercise;
  onSaved: (id: string) => void;
  onCancel?: () => void;
}) {
  const [name, setName] = useState(existing?.nameDe ?? initialName);
  const [primary, setPrimary] = useState<Muscle[]>(existing?.primary ?? initial?.primary ?? []);
  const [equipment, setEquipment] = useState<Equipment[]>(existing?.equipment ?? initial?.equipment ?? []);
  const [pattern, setPattern] = useState<MovementPattern>(existing?.pattern ?? initial?.pattern ?? "other");
  const [loadMode, setLoadMode] = useState<LoadMode>(existing?.loadMode ?? "load");
  const [unilateral, setUnilateral] = useState(Boolean(existing?.unilateral ?? initial?.unilateral));
  const [note, setNote] = useState(existing?.instructionsDe ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const submit = () =>
    start(async () => {
      setError(null);
      const input = { nameDe: name, primary, secondary: existing?.secondary ?? [], equipment, pattern, category: "strength" as const, loadMode, unilateral, note };
      const res = existing ? await updateCustomExercise(existing.id, input) : await createCustomExercise(input);
      if (!res.ok) return setError(res.message);
      await refreshCustomExercises();
      onSaved(res.id);
    });

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Field label="Name" htmlFor="custom-name">
        <Input id="custom-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="off" placeholder="z. B. Brustpresse (Gerät im Studio)" />
      </Field>
      <Field label="Zielmuskeln" hint="Bis zu drei. Zählt für dein Wochenvolumen.">
        <ChipGroup name="Zielmuskeln" max={3} options={MUSCLES.map((m) => ({ value: m, label: MUSCLE_LABELS_DE[m] }))} value={primary} onChange={setPrimary} />
      </Field>
      <Field label="Ausstattung">
        <ChipGroup name="Ausstattung" max={4} options={EQUIPMENT.map((e) => ({ value: e, label: EQUIPMENT_LABELS_DE[e] }))} value={equipment} onChange={setEquipment} />
      </Field>
      <Field label="Bewegung" htmlFor="custom-pattern" hint="Hilft bei Alternativen und der Auswertung.">
        <Select id="custom-pattern" value={pattern} onChange={(e) => setPattern(e.target.value as MovementPattern)}>
          {CUSTOM_PATTERNS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Erfassung">
        <Segmented
          name="Erfassung"
          value={loadMode}
          onChange={setLoadMode}
          options={[
            { value: "load", label: "Gewicht" },
            { value: "assisted", label: "Unterstützung" },
            { value: "time", label: "Zeit" },
          ]}
        />
      </Field>
      <label className="flex items-center gap-3 text-[15px]">
        <input type="checkbox" checked={unilateral} onChange={(e) => setUnilateral(e.target.checked)} className="h-5 w-5 accent-[var(--primary)]" />
        Einseitig (je Arm/Bein)
      </label>
      <Field label="Notiz" optional htmlFor="custom-note">
        <textarea
          id="custom-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={1000}
          rows={3}
          className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-[16px] text-text placeholder:text-muted focus:border-primary focus:outline-none"
          placeholder="Einstellung am Gerät, Ausführung …"
        />
      </Field>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <div className="flex gap-2">
        {onCancel ? (
          <Button type="button" variant="secondary" className="flex-1" onClick={onCancel}>
            Abbrechen
          </Button>
        ) : null}
        <Button type="submit" className="flex-1" disabled={pending}>
          {pending ? "Speichert …" : existing ? "Änderungen speichern" : "Übung anlegen"}
        </Button>
      </div>
    </form>
  );
}
