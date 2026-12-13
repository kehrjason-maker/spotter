"use client";

import { Check as CheckIcon, Plus, Search, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { CustomExerciseForm } from "@/components/training/custom-exercise-form";
import { useCustomExercises } from "@/lib/workout/custom-exercises";
import { useDeferredValue, useMemo, useState } from "react";
import { Input } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { rankAlternatives, type Alternative, type TrainingContext } from "@/lib/domain/exercises/alternatives";
import { currentOwner } from "@/lib/workout/store";
import { getExercise, ALL_EXERCISES, EXERCISES } from "@/lib/domain/exercises/catalog";

const ALL_COUNT = Math.floor(ALL_EXERCISES.length / 100) * 100;
import { searchExercises } from "@/lib/domain/exercises/search";
import { EQUIPMENT_LABELS_DE, type Exercise } from "@/lib/domain/exercises/types";
import { MUSCLE_LABELS_DE } from "@/lib/domain/muscles";
import { ExerciseThumb } from "@/components/training/exercise-thumb";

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
  onPickMany,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (exerciseId: string) => void;
  /** Mehrfachauswahl (Plan-Editor): Tippen markiert, „N hinzufügen“ übernimmt alle in Auswahlreihenfolge. */
  onPickMany?: (exerciseIds: string[]) => void;
  replacing?: string | null;
  title: string;
  context?: TrainingContext | null;
}) {
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const custom = useCustomExercises();
  const dq = useDeferredValue(q);
  const suggestions = useMemo(() => (replacing ? rankAlternatives(replacing, context) : []), [replacing, context]);
  const results = useMemo(
    () =>
      dq.trim()
        ? searchExercises(dq, { limit: 40 })
        : [...custom.filter((e) => !e.archived), ...[...EXERCISES].filter((e) => e.category === "strength").sort((a, b) => a.nameDe.localeCompare(b.nameDe, "de"))],
    [dq, custom],
  );
  const [filter, setFilter] = useState<"Alle" | "Favoriten" | "Zuletzt">("Alle");
  const [, refresh] = useState(0);
  const owner = open ? currentOwner() : null;
  function ids(kind: string): string[] {
    if (!owner) return [];
    try {
      const value = JSON.parse(localStorage.getItem("spotter:" + kind + ":" + owner) ?? "[]");
      return Array.isArray(value) ? value.filter(id => typeof id === "string") : [];
    } catch { return []; }
  }
  function save(kind: string, values: string[]) {
    if (!owner) return;
    try {
      localStorage.setItem("spotter:" + kind + ":" + owner, JSON.stringify(values));
      refresh(n => n + 1);
    } catch { /* Auswahl bleibt ohne lokalen Speicher möglich. */ }
  }
  function remember(values: string[]) {
    save("recent", [...new Set([...values, ...ids("recent")])].slice(0, 12));
  }
  const stars = ids("stars");
  const active = owner && !dq.trim() && !replacing ? filter : "Alle";
  const shown = active === "Alle" ? results : (active === "Favoriten" ? stars : ids("recent"))
    .map(id => getExercise(id)).filter((e): e is Exercise => Boolean(e && !e.archived));
  const close = () => {
    setQ("");
    setCreating(false);
    setSelected([]);
    setFilter("Alle");
    onClose();
  };
  const pick = (id: string) => {
    if (onPickMany) {
      setCreating(false);
      setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
      return;
    }
    setQ("");
    setCreating(false);
    remember([id]);
    setFilter("Alle");
    onPick(id);
  };
  const confirmMany = () => {
    const ids = selected;
    setQ("");
    setSelected([]);
    remember(ids);
    setFilter("Alle");
    onPickMany?.(ids);
  };

  if (creating)
    return (
      <Sheet open={open} onClose={close} title="Eigene Übung anlegen">
        <CustomExerciseForm initialName={q.trim()} onSaved={pick} onCancel={() => setCreating(false)} />
      </Sheet>
    );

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
          <AlternativeList items={suggestions} onPick={pick} selected={selected} />
          <p className="mb-1 mt-4 text-[13px] font-semibold uppercase tracking-wide text-muted">Alle Übungen</p>
        </>
      ) : null}
      {owner && !replacing && !q.trim() ? (
        <div className="mb-2 flex gap-1">
          {(["Alle", "Favoriten", "Zuletzt"] as const).map(label => (
            <button type="button" key={label} aria-pressed={filter === label} onClick={() => setFilter(label)}
              className="min-h-11 rounded-xl px-3 text-sm text-muted aria-pressed:bg-surface-2 aria-pressed:text-primary">{label}</button>
          ))}
        </div>
      ) : null}
      {!dq.trim() && active === "Alle" ? <p className="mb-1 text-[12px] text-muted">Gepflegte Grundübungen – die Suche findet über {ALL_COUNT} Übungen.</p> : null}
      {active !== "Alle" && !shown.length ? (
        <p className="py-4 text-sm text-muted">{active === "Favoriten" ? "Markiere Übungen unter Alle mit dem Stern." : "Hier erscheinen deine letzten 12 Auswahlen auf diesem Gerät."}</p>
      ) : <List items={shown} stars={stars} toggle={owner ? id => save("stars", stars.includes(id) ? stars.filter(x => x !== id) : [id, ...stars]) : undefined} onPick={pick} selected={selected} multi={Boolean(onPickMany)} />}
      <button type="button" onClick={() => setCreating(true)} className="mt-2 flex w-full items-center gap-2 rounded-xl px-1 py-3 text-left text-[15px] font-medium text-primary hover:bg-surface-2">
        <Plus className="h-4 w-4" aria-hidden />
        {dq.trim() ? `„${dq.trim()}“ als eigene Übung anlegen` : "Eigene Übung anlegen"}
      </button>
      {onPickMany && selected.length ? (
        <div className="sticky bottom-0 -mx-4 border-t border-border bg-surface px-4 pb-1 pt-3">
          <Button size="lg" onClick={confirmMany}>
            {selected.length === 1 ? "1 Übung hinzufügen" : `${selected.length} Übungen hinzufügen`}
          </Button>
        </div>
      ) : null}
    </Sheet>
  );
}

function Check({ on }: { on: boolean }) {
  return (
    <span aria-hidden className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full border", on ? "border-primary bg-primary text-on-primary" : "border-border")}>
      {on ? <CheckIcon className="h-4 w-4" /> : null}
    </span>
  );
}

function List({ items, onPick, selected, multi, stars, toggle }: { stars: string[]; toggle?: (id: string) => void; items: Exercise[]; onPick: (id: string) => void; selected: string[]; multi: boolean }) {
  if (!items.length) return <p className="py-6 text-center text-sm text-muted">Keine Übung gefunden.</p>;
  return (
    <ul className="divide-y divide-border">
      {items.map((e) => (
        <li key={e.id} className="flex items-center">
          <button type="button" aria-pressed={selected.includes(e.id) || undefined} onClick={() => onPick(e.id)} className="flex min-w-0 flex-1 items-center gap-3 px-1 py-2.5 text-left hover:bg-surface-2">
            <ExerciseThumb exercise={e} />
            <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-medium">
              {e.nameDe}
              {e.source === "custom" ? <span className="ml-2 rounded-full bg-surface-2 px-2 py-0.5 align-middle text-[12px] font-medium text-muted">Eigene</span> : null}
            </span>
            <span className="block text-[13px] text-muted">
              {e.primary.map((m) => MUSCLE_LABELS_DE[m]).join(", ") || "Ganzkörper"} · {e.equipment.map((x) => EQUIPMENT_LABELS_DE[x]).join(", ")}
            </span>
            </span>
            {multi ? <Check on={selected.includes(e.id)} /> : null}
          </button>
          {toggle ? <button type="button" aria-label={"Favorit: " + e.nameDe} aria-pressed={stars.includes(e.id)}
            onClick={() => toggle(e.id)} className="grid size-11 shrink-0 place-items-center text-muted aria-pressed:text-primary">
            <Star aria-hidden className="size-5" fill={stars.includes(e.id) ? "currentColor" : "none"} />
          </button> : null}
        </li>
      ))}
    </ul>
  );
}

function AlternativeList({ items, onPick, selected }: { items: Alternative[]; onPick: (id: string) => void; selected: string[] }) {
  return (
    <ul className="divide-y divide-border">
      {items.map(({ exercise: e, reasons, caution }) => (
        <li key={e.id}>
          <button type="button" aria-pressed={selected.includes(e.id) || undefined} onClick={() => onPick(e.id)} className="flex w-full items-center gap-3 px-1 py-2.5 text-left hover:bg-surface-2">
            <ExerciseThumb exercise={e} />
            <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-medium">{e.nameDe}</span>
            <span className="block text-[13px] text-muted">
              {e.primary.map((m) => MUSCLE_LABELS_DE[m]).join(", ") || "Ganzkörper"}
              {reasons.length ? ` · ${reasons.join(", ")}` : ""}
            </span>
            {caution ? <span className="block text-[13px] text-warning">{caution}</span> : null}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
