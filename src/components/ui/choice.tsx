"use client";

import { cn } from "@/lib/cn";
import { Check } from "lucide-react";

export interface ChoiceOption<T extends string | number> {
  value: T;
  label: string;
  description?: string;
}

/** Auswahlliste als große, gut tippbare Zeilen (Single oder Multi). */
export function ChoiceList<T extends string | number>({
  options,
  value,
  onChange,
  multiple,
  max,
  name,
}: {
  options: ChoiceOption<T>[];
  value: T[];
  onChange: (v: T[]) => void;
  multiple?: boolean;
  max?: number;
  name: string;
}) {
  const toggle = (v: T) => {
    if (!multiple) return onChange([v]);
    if (value.includes(v)) return onChange(value.filter((x) => x !== v));
    if (max && value.length >= max) return;
    onChange([...value, v]);
  };
  return (
    <div role={multiple ? "group" : "radiogroup"} aria-label={name} className="space-y-2">
      {options.map((o) => {
        const selected = value.includes(o.value);
        const disabled = !selected && multiple && max !== undefined && value.length >= max;
        return (
          <button
            key={String(o.value)}
            type="button"
            role={multiple ? "checkbox" : "radio"}
            aria-checked={selected}
            disabled={disabled}
            onClick={() => toggle(o.value)}
            className={cn(
              "flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors",
              selected ? "border-primary bg-primary-soft" : "border-border bg-surface hover:bg-surface-2",
              disabled && "opacity-40",
            )}
          >
            <span className="flex-1">
              <span className="block text-[15px] font-medium">{o.label}</span>
              {o.description ? <span className="mt-0.5 block text-[13px] text-muted">{o.description}</span> : null}
            </span>
            <span
              className={cn(
                "grid h-5 w-5 shrink-0 place-items-center rounded-full border",
                selected ? "border-primary bg-primary text-on-primary" : "border-border",
              )}
            >
              {selected ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Kompakte Chips für Mehrfachauswahl (z. B. Equipment, Wochentage). */
export function ChipGroup<T extends string | number>({
  options,
  value,
  onChange,
  max,
  name,
}: {
  options: ChoiceOption<T>[];
  value: T[];
  onChange: (v: T[]) => void;
  max?: number;
  name: string;
}) {
  return (
    <div role="group" aria-label={name} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const selected = value.includes(o.value);
        const disabled = !selected && max !== undefined && value.length >= max;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="checkbox"
            aria-checked={selected}
            disabled={disabled}
            onClick={() =>
              onChange(selected ? value.filter((x) => x !== o.value) : [...value, o.value])
            }
            className={cn(
              "h-9 rounded-full border px-3.5 text-sm transition-colors",
              selected ? "border-primary bg-primary-soft text-text" : "border-border bg-surface text-muted hover:text-text",
              disabled && "opacity-40",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Segmentierte Auswahl für wenige, kurze Optionen. */
export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  name,
}: {
  options: ChoiceOption<T>[];
  value: T;
  onChange: (v: T) => void;
  name: string;
}) {
  return (
    <div role="radiogroup" aria-label={name} className="flex rounded-xl bg-surface-2 p-1">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "h-9 flex-1 rounded-lg text-sm font-medium transition-colors",
            value === o.value ? "bg-surface text-text shadow-sm" : "text-muted",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
