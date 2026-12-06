"use client";

import { Search } from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import { Input } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { rankAlternatives, type Alternative, type TrainingContext } from "@/lib/domain/exercises/alternatives";
import { EXERCISES } from "@/lib/domain/exercises/catalog";
import { searchExercises } from "@/lib/domain/exercises/search";
import type { Exercise } from "@/lib/domain/exercises/types";
import { MUSCLE_LABELS_DE } from "@/lib/domain/muscles";

/**
 * Auswahl einer Übung; beim Ersetzen werden passende Alternativen zuerst gezeigt
 * (gleiche Zielmuskeln/Bewegungsmuster, vorhandene Ausstattung, Einschränkungen beachtet).
 */
export function ExercisePicker({
  open,
  onClose,
  onPick,
  replacing,
  title,
  context = null,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (exerciseId: string) => void;
  replacing?: string | null;
  title: string;
  context?: TrainingContext | null;
}) {
  const [q, setQ] = useState("");
  const dq = useDeferredValue(q);
  const suggestions = useMemo(() => (replacing ? rankAlternatives(replacing, context) : []), [replacing, context]);
  const results = useMemo(
    () => (dq.trim() ? searchExercises(dq, { limit: 40 }) : [...EXERCISES].filter((e) => e.category === "strength").sort((a, b) => a.nameDe.localeCompare(b.nameDe, "de"))),
    [dq],
  );
  const close = () => {
    setQ("");
    onClose();
  };

  return (
    <Sheet open={open} onClose={close} title={title}>
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Übung suchen" aria-label="Übung suchen" type="search" className="pl-9" />
      </div>
      {!dq.trim() && replacing && !suggestions.length ? <p className="mb-3 text-[13px] text-muted">Keine passende Alternative mit deiner Ausstattung gefunden.</p> : null}
      {!dq.trim() && suggestions.length ? (
        <>
          <p className="mb-1 text-[13px] font-semibold uppercase tracking-wide text-muted">Passende Alternativen</p>
          {context ? null : <p className="mb-1 text-[12px] text-muted">Ausstattung unbekannt – Vorschläge sind nicht danach gefiltert.</p>}
          <AlternativeList items={suggestions} onPick={(id) => { setQ(""); onPick(id); }} />
          <p className="mb-1 mt-4 text-[13px] font-semibold uppercase tracking-wide text-muted">Alle Übungen</p>
        </>
      ) : null}
      <List items={results} onPick={(id) => { setQ(""); onPick(id); }} />
    </Sheet>
  );
}

function List({ items, onPick }: { items: Exercise[]; onPick: (id: string) => void }) {
  if (!items.length) return <p className="py-6 text-center text-sm text-muted">Keine Übung gefunden.</p>;
  return (
    <ul className="divide-y divide-border">
      {items.map((e) => (
        <li key={e.id}>
          <button type="button" onClick={() => onPick(e.id)} className="block w-full px-1 py-2.5 text-left hover:bg-surface-2">
            <span className="block text-[15px] font-medium">{e.nameDe}</span>
            <span className="block text-[13px] text-muted">{e.primary.map((m) => MUSCLE_LABELS_DE[m]).join(", ") || "Ganzkörper"}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function AlternativeList({ items, onPick }: { items: Alternative[]; onPick: (id: string) => void }) {
  return (
    <ul className="divide-y divide-border">
      {items.map(({ exercise: e, reasons, caution }) => (
        <li key={e.id}>
          <button type="button" onClick={() => onPick(e.id)} className="block w-full px-1 py-2.5 text-left hover:bg-surface-2">
            <span className="block text-[15px] font-medium">{e.nameDe}</span>
            <span className="block text-[13px] text-muted">
              {e.primary.map((m) => MUSCLE_LABELS_DE[m]).join(", ") || "Ganzkörper"}
              {reasons.length ? ` · ${reasons.join(", ")}` : ""}
            </span>
            {caution ? <span className="block text-[13px] text-warning">{caution}</span> : null}
          </button>
        </li>
      ))}
    </ul>
  );
}
