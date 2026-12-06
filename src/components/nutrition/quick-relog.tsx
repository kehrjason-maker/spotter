"use client";

import { Check, RotateCcw } from "lucide-react";
import { useState } from "react";
import type { DiaryEntry, MealSlot } from "@/lib/domain/nutrition/diary";
import { MEAL_LABELS_DE } from "@/lib/domain/nutrition/diary";
import { saveEntries } from "@/lib/nutrition/store";
import { formatNumberDe } from "@/lib/dates";

/** Zuletzt erfassten Eintrag mit einem Tipp erneut eintragen (gleiche Menge, aktuelle Mahlzeit). */
export function QuickRelog({ entry, date, slot }: { entry: DiaryEntry; date: string; slot: MealSlot }) {
  const [done, setDone] = useState(false);
  if (done)
    return (
      <p className="flex items-center gap-2 text-sm text-primary" role="status">
        <Check className="h-4 w-4" /> {entry.name} bei {MEAL_LABELS_DE[slot]} eingetragen
      </p>
    );
  return (
    <button
      type="button"
      onClick={() => {
        const now = new Date().toISOString();
        saveEntries([{ ...entry, id: crypto.randomUUID(), date, slot, label: null, updatedAt: now, deletedAt: null }]);
        setDone(true);
      }}
      className="flex w-full items-center gap-3 rounded-xl bg-surface-2 px-3 py-2.5 text-left hover:bg-border"
    >
      <RotateCcw className="h-4 w-4 shrink-0 text-muted" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] text-muted">Erneut eintragen ({MEAL_LABELS_DE[slot]})</span>
        <span className="block truncate text-[15px]">{entry.name}</span>
      </span>
      {entry.nutrients.kcal !== null ? <span className="shrink-0 text-sm text-muted tabular">{formatNumberDe(entry.nutrients.kcal)} kcal</span> : null}
    </button>
  );
}
