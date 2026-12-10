"use client";

import { useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import type { WorkoutTemplate } from "@/lib/domain/workout/session";
import { StartWorkoutButton } from "@/components/workout/start-button";

export interface PickerUnit {
  id: string;
  name: string;
  summary: string;
  template: WorkoutTemplate | null;
}

/**
 * Nächste Einheit mit Auswahl: Spotter empfiehlt eine Einheit (zentrale Logik in training/next.ts),
 * der Nutzer kann aber jede Einheit des aktiven Plans direkt wählen und starten – wichtig bei flexiblen Plänen.
 */
export function UnitPicker({
  units,
  recommendedId,
  eyebrow,
  restTitle,
  recommendedLabel,
  recommendedPrimary,
  children,
}: {
  units: PickerUnit[];
  /** Empfohlene Einheit; null = Ruhetag ohne Empfehlung. */
  recommendedId: string | null;
  eyebrow: string;
  restTitle: string;
  /** Beschriftung des Startknopfs der empfohlenen Einheit („PUSH starten“, „… nachholen“, „… vorziehen“). */
  recommendedLabel: string | null;
  /** Empfohlene Einheit ist heute dran (Hauptaktion) oder nur vorziehbar (zweitrangig). */
  recommendedPrimary: boolean;
  /** Hinweise und Wochenleiste zwischen Überschrift und Auswahl. */
  children?: ReactNode;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(recommendedId);
  const selected = units.find((u) => u.id === selectedId) ?? null;
  const isRecommended = selected !== null && selected.id === recommendedId;
  return (
    <>
      <p className="text-[13px] font-semibold uppercase tracking-wide text-muted">{selected && !isRecommended ? "Selbst gewählt" : eyebrow}</p>
      <h2 id="next-unit" className="mt-1 text-[28px] font-semibold leading-tight tracking-tight">
        {selected ? selected.name : restTitle}
      </h2>
      {selected ? <p className="mt-1 text-[15px] text-muted tabular">{selected.summary}</p> : null}
      {children}
      {units.length > 1 ? (
        <div className="mt-4">
          <p id="unit-choice" className="mb-1.5 text-[13px] text-muted">
            Andere Einheit wählen
          </p>
          <div role="group" aria-labelledby="unit-choice" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
            {units.map((u) => (
              <button
                key={u.id}
                type="button"
                aria-pressed={u.id === selectedId}
                onClick={() => setSelectedId(u.id)}
                className={cn(
                  "h-10 shrink-0 rounded-full border px-3.5 text-[14px] font-medium transition-colors",
                  u.id === selectedId ? "border-primary bg-primary-soft text-primary" : "border-border bg-surface text-text hover:bg-surface-2",
                )}
              >
                {u.name}
                {u.id === recommendedId ? <span className="sr-only"> (empfohlen)</span> : null}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {selected?.template ? (
        <div className="mt-4">
          <StartWorkoutButton
            key={selected.id}
            template={selected.template}
            label={isRecommended && recommendedLabel ? recommendedLabel : `${selected.name} starten`}
            size="lg"
            variant={isRecommended && !recommendedPrimary ? "secondary" : "primary"}
            hideWhenOtherActive
          />
        </div>
      ) : null}
    </>
  );
}
