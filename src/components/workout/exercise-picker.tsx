"use client";

import { Search } from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import { Input } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { EXERCISES, getExercise } from "@/lib/domain/exercises/catalog";
import { searchExercises } from "@/lib/domain/exercises/search";
import type { Exercise } from "@/lib/domain/exercises/types";
import { MUSCLE_LABELS_DE } from "@/lib/domain/muscles";

/** Auswahl einer Übung; beim Ersetzen werden passende Alternativen zuerst gezeigt. */
export function ExercisePicker({
  open,
  onClose,
  onPick,
  replacing,
  title,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (exerciseId: string) => void;
  replacing?: string | null;
  title: string;
}) {
  const [q, setQ] = useState("");
  const dq = useDeferredValue(q);
  const suggestions = useMemo(() => (replacing ? alternativesFor(replacing) : []), [replacing]);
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
      {!dq.trim() && suggestions.length ? (
        <>
          <p className="mb-1 text-[13px] font-semibold uppercase tracking-wide text-muted">Passende Alternativen</p>
          <List items={suggestions} onPick={(id) => { setQ(""); onPick(id); }} />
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

function alternativesFor(id: string): Exercise[] {
  const ex = getExercise(id);
  if (!ex) return [];
  const listed = ex.alternatives.map(getExercise).filter((e): e is Exercise => Boolean(e));
  const samePattern = EXERCISES.filter((e) => e.id !== id && e.pattern === ex.pattern && !ex.alternatives.includes(e.id));
  return [...listed, ...samePattern].slice(0, 8);
}
