"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useDeferredValue, useMemo, useState } from "react";
import { ChipGroup } from "@/components/ui/choice";
import { Input } from "@/components/ui/field";
import { EXERCISES } from "@/lib/domain/exercises/catalog";
import { searchExercises } from "@/lib/domain/exercises/search";
import { EQUIPMENT_LABELS_DE } from "@/lib/domain/exercises/types";
import { MUSCLE_LABELS_DE, PRIORITY_GROUP_LABELS_DE, PRIORITY_GROUP_MUSCLES, PRIORITY_GROUPS, type PriorityGroup } from "@/lib/domain/muscles";

export function ExerciseLibrary() {
  const [q, setQ] = useState("");
  const [groups, setGroups] = useState<PriorityGroup[]>([]);
  const dq = useDeferredValue(q);
  const list = useMemo(() => {
    const base = dq.trim() ? searchExercises(dq, { limit: 100 }) : [...EXERCISES].sort((a, b) => a.nameDe.localeCompare(b.nameDe, "de"));
    if (!groups.length) return base;
    const muscles = new Set(groups.flatMap((g) => PRIORITY_GROUP_MUSCLES[g]));
    return base.filter((e) => e.primary.some((m) => muscles.has(m)));
  }, [dq, groups]);

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Suchen: Bankdrücken, squat, latzug …" className="pl-9" aria-label="Übung suchen" type="search" />
      </div>
      <ChipGroup name="Muskelgruppe filtern" options={PRIORITY_GROUPS.map((g) => ({ value: g, label: PRIORITY_GROUP_LABELS_DE[g] }))} value={groups} onChange={setGroups} />
      <p className="text-sm text-muted" aria-live="polite">
        {list.length} Übungen
      </p>
      <ul className="divide-y divide-border rounded-card bg-surface">
        {list.map((e) => (
          <li key={e.id}>
            <Link href={`/training/exercises/${e.id}`} className="block px-4 py-3 hover:bg-surface-2">
              <p className="text-[15px] font-medium">{e.nameDe}</p>
              <p className="text-[13px] text-muted">
                {e.primary.map((m) => MUSCLE_LABELS_DE[m]).join(", ") || "Ganzkörper"} · {e.equipment.map((x) => EQUIPMENT_LABELS_DE[x]).join(", ")}
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
