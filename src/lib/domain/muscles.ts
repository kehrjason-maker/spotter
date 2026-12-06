/**
 * Muskelgruppen-Modell.
 *
 * `Muscle` ist die feine, interne Ebene (Volumenmodell, Übungs-Mapping).
 * `PriorityGroup` ist die grobe Ebene, die Nutzer im Onboarding auswählen.
 */

export const MUSCLES = [
  "chest",
  "lats",
  "upper_back",
  "front_delts",
  "side_delts",
  "rear_delts",
  "biceps",
  "triceps",
  "forearms",
  "quads",
  "hamstrings",
  "glutes",
  "calves",
  "abs",
  "lower_back",
  "adductors",
] as const;

export type Muscle = (typeof MUSCLES)[number];

export const MUSCLE_LABELS_DE: Record<Muscle, string> = {
  chest: "Brust",
  lats: "Latissimus",
  upper_back: "Oberer Rücken",
  front_delts: "Vordere Schulter",
  side_delts: "Seitliche Schulter",
  rear_delts: "Hintere Schulter",
  biceps: "Bizeps",
  triceps: "Trizeps",
  forearms: "Unterarme",
  quads: "Quadrizeps",
  hamstrings: "Beinbeuger",
  glutes: "Gesäß",
  calves: "Waden",
  abs: "Bauch",
  lower_back: "Unterer Rücken",
  adductors: "Adduktoren",
};

export const PRIORITY_GROUPS = [
  "chest",
  "back",
  "shoulders",
  "biceps",
  "triceps",
  "quads",
  "hamstrings",
  "glutes",
  "calves",
  "abs",
] as const;

export type PriorityGroup = (typeof PRIORITY_GROUPS)[number];

export const PRIORITY_GROUP_LABELS_DE: Record<PriorityGroup, string> = {
  chest: "Brust",
  back: "Rücken",
  shoulders: "Schultern",
  biceps: "Bizeps",
  triceps: "Trizeps",
  quads: "Oberschenkel vorne",
  hamstrings: "Oberschenkel hinten",
  glutes: "Gesäß",
  calves: "Waden",
  abs: "Bauch",
};

/** Welche feinen Muskeln eine Prioritätsgruppe umfasst. */
export const PRIORITY_GROUP_MUSCLES: Record<PriorityGroup, readonly Muscle[]> = {
  chest: ["chest"],
  back: ["lats", "upper_back"],
  // Schulterpriorität zielt primär auf seitliche und hintere Schulter:
  // die vordere Schulter erhält über Druckübungen bereits viel indirektes Volumen.
  shoulders: ["side_delts", "rear_delts"],
  biceps: ["biceps"],
  triceps: ["triceps"],
  quads: ["quads"],
  hamstrings: ["hamstrings"],
  glutes: ["glutes"],
  calves: ["calves"],
  abs: ["abs"],
};

/**
 * Größe der Muskelgruppe für die Volumenplanung.
 * "large" erhält mehr Basisvolumen, "small" weniger (da sie bereits viel
 * indirektes Volumen durch Verbundübungen erhält).
 */
export const MUSCLE_SIZE: Record<Muscle, "large" | "medium" | "small"> = {
  chest: "large",
  lats: "large",
  upper_back: "large",
  quads: "large",
  hamstrings: "medium",
  glutes: "medium",
  front_delts: "small",
  side_delts: "medium",
  rear_delts: "small",
  biceps: "medium",
  triceps: "medium",
  forearms: "small",
  calves: "medium",
  abs: "small",
  lower_back: "small",
  adductors: "small",
};

/** Muskeln, für die der Planer aktiv direktes Volumen einplant. */
export const PLANNED_MUSCLES: readonly Muscle[] = [
  "chest",
  "lats",
  "upper_back",
  "side_delts",
  "rear_delts",
  "biceps",
  "triceps",
  "quads",
  "hamstrings",
  "glutes",
  "calves",
  "abs",
];

export function musclesForPriorities(groups: readonly PriorityGroup[]): Set<Muscle> {
  const set = new Set<Muscle>();
  for (const g of groups) for (const m of PRIORITY_GROUP_MUSCLES[g]) set.add(m);
  return set;
}
