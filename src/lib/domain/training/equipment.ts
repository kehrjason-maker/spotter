import { EQUIPMENT_LABELS_DE, GYM_EQUIPMENT, type Equipment } from "../exercises/types";

export type TrainingLocation = "gym" | "home";

export interface AvailableEquipment {
  equipment: Equipment[];
  /**
   * true = Fitnessstudio: Welche Geräte es dort genau gibt, ist unbekannt. Spotter geht von der
   * üblichen Studioausstattung aus und warnt deshalb nicht vor „fehlendem“ Equipment.
   */
  assumed: boolean;
}

/**
 * Verfügbare Ausstattung aus den Trainingsangaben – einzige Quelle für Prüfung, Alternativen und Generator.
 *
 * Gespeichert wird beim Fitnessstudio bewusst eine leere Liste (`location = "gym"`, `equipment = []`),
 * weil der Nutzer dort keine Geräte einzeln auswählt. Eine leere Liste heißt dann „übliche Studioausstattung“,
 * nicht „nichts vorhanden“. Beim Homegym gilt genau die angegebene Liste.
 */
export function availableEquipment(location: string | null | undefined, stored: readonly string[] | null | undefined): AvailableEquipment {
  if (location === "gym") return { equipment: [...GYM_EQUIPMENT], assumed: true };
  const known = new Set<string>(GYM_EQUIPMENT);
  return { equipment: (stored ?? []).filter((e): e is Equipment => known.has(e)), assumed: false };
}

/** Fehlende Geräte einer Übung, gemessen an der angegebenen Ausstattung (Körpergewicht ist immer vorhanden). */
export function missingEquipment(required: readonly Equipment[], available: readonly Equipment[]): Equipment[] {
  const have = new Set<Equipment>([...available, "bodyweight"]);
  return required.filter((e) => !have.has(e));
}

export function missingEquipmentMessage(exerciseName: string, missing: readonly Equipment[]): string {
  const labels = missing.map((e) => EQUIPMENT_LABELS_DE[e]);
  const list = labels.length > 1 ? `${labels.slice(0, -1).join(", ")} und ${labels.at(-1)}` : labels[0];
  return `${exerciseName} benötigt ${list} (laut deinen Angaben zur Ausstattung nicht vorhanden).`;
}

/**
 * Gespeicherte Planhinweise für die Anzeige: Pläne, die vor der Korrektur vom 10.12.2026 im Fitnessstudio
 * erstellt oder importiert wurden, enthalten falsche „fehlendes Equipment“-Hinweise (leere Liste galt als „nichts“).
 * Bei angenommener Studioausstattung werden diese nicht mehr angezeigt; alle anderen Hinweise bleiben.
 */
export function displayedPlanIssues<T extends { code: string }>(issues: readonly T[], equipmentAssumed: boolean): T[] {
  return equipmentAssumed ? issues.filter((i) => i.code !== "missing_equipment") : [...issues];
}
