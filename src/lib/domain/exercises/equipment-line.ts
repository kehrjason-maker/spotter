import { EQUIPMENT_LABELS_DE, type Equipment, type Exercise } from "./types";

/** Geräte, die als Ausstattung einer Übung nichts aussagen (stehen bei fast jeder Übung dabei). */
const QUIET_EQUIPMENT = new Set<Equipment>(["bench", "rack", "bodyweight"]);

/** Kurze Geräteangabe für Listen, z. B. „Kurzhanteln“ oder „Kabelzug · Griff“. */
export function equipmentLine(exercise: Pick<Exercise, "equipment"> | undefined | null): string {
  const eq = exercise?.equipment ?? [];
  const shown = eq.filter((e) => !QUIET_EQUIPMENT.has(e));
  const list = (shown.length ? shown : eq).slice(0, 2).map((e) => EQUIPMENT_LABELS_DE[e]);
  return list.join(" · ") || "Ohne Geräte";
}
