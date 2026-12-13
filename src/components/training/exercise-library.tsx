"use client";

import { Plus, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CustomExerciseForm } from "@/components/training/custom-exercise-form";
import { Sheet } from "@/components/ui/sheet";
import { useCustomExercises } from "@/lib/workout/custom-exercises";
import { useDeferredValue, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { ChipGroup } from "@/components/ui/choice";
import { Input } from "@/components/ui/field";
import { ALL_EXERCISES } from "@/lib/domain/exercises/catalog";
import { filterExercises, EQUIPMENT_FILTERS, type EquipmentFilter } from "@/lib/domain/exercises/filter";
import { searchExercises } from "@/lib/domain/exercises/search";
import { EQUIPMENT_LABELS_DE, type Exercise } from "@/lib/domain/exercises/types";
import { ExerciseThumb } from "./exercise-thumb";
import { MUSCLE_LABELS_DE, PRIORITY_GROUP_LABELS_DE, PRIORITY_GROUPS, type PriorityGroup } from "@/lib/domain/muscles";

const PAGE = 60;
const CATEGORIES = [
  { value: "strength", label: "Kraft" },
  { value: "mobility", label: "Mobilität & Dehnen" },
  { value: "cardio", label: "Ausdauer" },
] as const;
type Category = (typeof CATEGORIES)[number]["value"];

const SORTED = [...ALL_EXERCISES].sort((a, b) => a.nameDe.localeCompare(b.nameDe, "de"));

export function ExerciseLibrary() {
  const [q, setQ] = useState("");
  const [groups, setGroups] = useState<PriorityGroup[]>([]);
  const [equipment, setEquipment] = useState<EquipmentFilter[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [shown, setShown] = useState(PAGE);
  const [creating, setCreating] = useState(false);
  const router = useRouter();
  const custom = useCustomExercises();
  const dq = useDeferredValue(q);
  const list = useMemo(() => {
    const own = custom.filter((e) => !e.archived).sort((a, b) => a.nameDe.localeCompare(b.nameDe, "de"));
    const base: Exercise[] = dq.trim() ? searchExercises(dq, { limit: 300 }) : [...own, ...SORTED];
    return filterExercises(base, { groups, equipment, categories });
  }, [dq, groups, equipment, categories, custom]);
  const reset = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setShown(PAGE);
  };

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <Input value={q} onChange={(e) => reset(setQ)(e.target.value)} placeholder="Suchen: Bankdrücken, squat, latzug …" className="pl-9" aria-label="Übung suchen" type="search" />
      </div>
      <Button variant="secondary" className="w-full" onClick={() => setCreating(true)}>
        <Plus className="h-4 w-4" aria-hidden /> Eigene Übung anlegen
      </Button>
      <Sheet open={creating} onClose={() => setCreating(false)} title="Eigene Übung anlegen">
        {creating ? (
          <CustomExerciseForm
            initialName={q.trim()}
            onCancel={() => setCreating(false)}
            onSaved={(id) => {
              setCreating(false);
              router.push(`/training/exercises/${id}`);
            }}
          />
        ) : null}
      </Sheet>
      <details className="rounded-card bg-surface px-4 py-3" open={groups.length + equipment.length + categories.length > 0 || undefined}>
        <summary className="cursor-pointer text-[15px] font-medium">
          Filter{groups.length + equipment.length + categories.length ? ` (${groups.length + equipment.length + categories.length})` : ""}
        </summary>
        <div className="mt-3 space-y-3">
          <ChipGroup name="Muskelgruppe filtern" options={PRIORITY_GROUPS.map((g) => ({ value: g, label: PRIORITY_GROUP_LABELS_DE[g] }))} value={groups} onChange={reset(setGroups)} />
          <ChipGroup name="Ausstattung filtern" options={EQUIPMENT_FILTERS.map((f) => ({ value: f.value, label: f.label }))} value={equipment} onChange={reset(setEquipment)} />
          <ChipGroup name="Art filtern" options={CATEGORIES.map((c) => ({ value: c.value, label: c.label }))} value={categories} onChange={reset(setCategories)} />
        </div>
      </details>
      <p className="text-sm text-muted" aria-live="polite">
        {list.length} {list.length === 1 ? "Übung" : "Übungen"}
      </p>
      <ul className="divide-y divide-border rounded-card bg-surface">
        {list.slice(0, shown).map((e) => (
          <li key={e.id}>
            <Link href={`/training/exercises/${e.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2">
              <ExerciseThumb exercise={e} />
              <div className="min-w-0 flex-1">
              <p className="text-[15px] font-medium">
                {e.nameDe}
                {e.source === "custom" ? <span className="ml-2 rounded-full bg-surface-2 px-2 py-0.5 align-middle text-[12px] font-medium text-muted">Eigene</span> : null}
              </p>
              <p className="text-[13px] text-muted">
                {e.primary.map((m) => MUSCLE_LABELS_DE[m]).join(", ") || "Ganzkörper"} · {e.equipment.map((x) => EQUIPMENT_LABELS_DE[x]).join(", ")}
              </p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
      {list.length > shown ? (
        <Button variant="secondary" className="w-full" onClick={() => setShown((s) => s + PAGE)}>
          Weitere anzeigen ({list.length - shown})
        </Button>
      ) : null}
      <p className="px-1 text-[12px] text-muted">
        {ALL_EXERCISES.filter((e) => !e.source || e.source === "spotter-gym").length} Übungen mit ausführlicher deutscher Anleitung von Spotter, weitere aus der gemeinfreien Free Exercise DB (deutsche Namen von Spotter).
      </p>
    </div>
  );
}
