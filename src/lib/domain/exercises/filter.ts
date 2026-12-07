import { PRIORITY_GROUP_MUSCLES, type PriorityGroup } from "../muscles";
import type { Equipment, Exercise } from "./types";

/** Grobe Ausstattungsgruppen für Filter (Nutzer denken nicht in einzelnen Geräten). */
export const EQUIPMENT_FILTERS = [
  { value: "free_weights", label: "Freie Gewichte", equipment: ["barbell", "dumbbell", "ez_bar", "kettlebell", "trap_bar"] },
  { value: "machines", label: "Maschinen & Kabel", equipment: ["machine", "cable", "smith_machine"] },
  { value: "bodyweight", label: "Körpergewicht", equipment: ["bodyweight", "pullup_bar", "dip_station", "suspension_trainer"] },
  { value: "small", label: "Bänder, Bälle, Rolle", equipment: ["band", "medicine_ball", "exercise_ball", "foam_roller"] },
  { value: "special", label: "Spezial (Box, Strongman, Cardio)", equipment: ["plyo_box", "strongman", "cardio_machine"] },
] as const satisfies readonly { value: string; label: string; equipment: readonly Equipment[] }[];
export type EquipmentFilter = (typeof EQUIPMENT_FILTERS)[number]["value"];

export function filterExercises(
  list: Exercise[],
  f: { groups?: PriorityGroup[]; equipment?: EquipmentFilter[]; categories?: Exercise["category"][] },
): Exercise[] {
  const muscles = f.groups?.length ? new Set(f.groups.flatMap((g) => PRIORITY_GROUP_MUSCLES[g])) : null;
  const eq = f.equipment?.length ? new Set<Equipment>(EQUIPMENT_FILTERS.filter((x) => f.equipment!.includes(x.value)).flatMap((x) => x.equipment)) : null;
  const cats = f.categories?.length ? new Set(f.categories) : null;
  return list.filter(
    (e) =>
      (!muscles || e.primary.some((m) => muscles.has(m))) &&
      // Hilfsmittel wie Bank oder Rack zählen nicht als eigene Ausstattungsart
      (!eq || matchesEquipment(e, eq)) &&
      (!cats || cats.has(e.category)),
  );
}

function matchesEquipment(e: Exercise, eq: Set<Equipment>): boolean {
  // Hilfsmittel wie Bank oder Rack zählen nicht als eigene Ausstattungsart
  const main = e.equipment.filter((x) => x !== "bench" && x !== "rack");
  return (main.length ? main : (["bodyweight"] as Equipment[])).every((x) => eq.has(x));
}
