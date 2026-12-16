/**
 * Beanspruchte Muskeln eines Trainingstags für die anatomische Übersicht.
 * Gleiche Näherung wie das Wochenvolumen: Arbeitssätze zählen für Hauptmuskeln voll,
 * für Hilfsmuskeln halb. Ohne Katalogeintrag zählt die Übung nicht (nichts wird erfunden).
 */
import type { Exercise } from "../exercises/types";
import type { Muscle } from "../muscles";

export type MuscleLevel = "primary" | "secondary";

export interface MuscleLoad {
  /** Arbeitssätze, in denen der Muskel Hauptmuskel ist. */
  direct: number;
  /** Arbeitssätze, in denen er Hilfsmuskel ist (zählen halb). */
  indirect: number;
}

export function muscleLoad(
  exercises: readonly { exerciseId: string; sets: number }[],
  lookup: (id: string) => Pick<Exercise, "primary" | "secondary"> | undefined,
): Map<Muscle, MuscleLoad> {
  const out = new Map<Muscle, MuscleLoad>();
  const add = (m: Muscle, key: keyof MuscleLoad, n: number) => {
    const cur = out.get(m) ?? { direct: 0, indirect: 0 };
    cur[key] += n;
    out.set(m, cur);
  };
  for (const e of exercises) {
    const ex = lookup(e.exerciseId);
    if (!ex || e.sets <= 0) continue;
    for (const m of new Set(ex.primary)) add(m, "direct", e.sets);
    for (const m of new Set(ex.secondary)) if (!ex.primary.includes(m)) add(m, "indirect", e.sets);
  }
  return out;
}

/** Hauptmuskel (mindestens ein direkter Satz) oder nur mitbeansprucht. */
export function muscleLevels(load: Map<Muscle, MuscleLoad>): Map<Muscle, MuscleLevel> {
  const out = new Map<Muscle, MuscleLevel>();
  for (const [m, l] of load) {
    if (l.direct > 0) out.set(m, "primary");
    else if (l.indirect > 0) out.set(m, "secondary");
  }
  return out;
}

/** Muskeln nach Belastung sortiert (direkt + halb indirekt), für die Legende. */
export function rankedMuscles(load: Map<Muscle, MuscleLoad>): { muscle: Muscle; sets: number; level: MuscleLevel }[] {
  return [...load]
    .map(([muscle, l]) => ({ muscle, sets: l.direct + l.indirect / 2, level: (l.direct > 0 ? "primary" : "secondary") as MuscleLevel }))
    .filter((x) => x.sets > 0)
    .sort((a, b) => b.sets - a.sets || a.muscle.localeCompare(b.muscle));
}
