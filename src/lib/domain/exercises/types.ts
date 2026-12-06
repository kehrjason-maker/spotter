import type { Muscle } from "../muscles";

export const EQUIPMENT = [
  "barbell",
  "dumbbell",
  "ez_bar",
  "kettlebell",
  "rack",
  "bench",
  "pullup_bar",
  "dip_station",
  "cable",
  "machine",
  "smith_machine",
  "band",
  "bodyweight",
  "cardio_machine",
] as const;
export type Equipment = (typeof EQUIPMENT)[number];

export const EQUIPMENT_LABELS_DE: Record<Equipment, string> = {
  barbell: "Langhantel",
  dumbbell: "Kurzhanteln",
  ez_bar: "SZ-Stange",
  kettlebell: "Kettlebell",
  rack: "Rack / Ständer",
  bench: "Hantelbank",
  pullup_bar: "Klimmzugstange",
  dip_station: "Dipstation",
  cable: "Kabelzug",
  machine: "Maschinen",
  smith_machine: "Multipresse",
  band: "Widerstandsbänder",
  bodyweight: "Körpergewicht",
  cardio_machine: "Cardiogeräte",
};

/** Equipment, das in einem kommerziellen Fitnessstudio als vorhanden gilt. */
export const GYM_EQUIPMENT: readonly Equipment[] = EQUIPMENT;

export type MovementPattern =
  | "horizontal_push"
  | "vertical_push"
  | "horizontal_pull"
  | "vertical_pull"
  | "squat"
  | "hinge"
  | "lunge"
  | "knee_extension"
  | "knee_flexion"
  | "hip_extension"
  | "hip_adduction"
  | "elbow_flexion"
  | "elbow_extension"
  | "shoulder_abduction"
  | "chest_fly"
  | "rear_delt_fly"
  | "shrug"
  | "calf_raise"
  | "core_flexion"
  | "core_stability"
  | "cardio"
  | "mobility";

export type Joint = "shoulder" | "knee" | "lower_back" | "elbow" | "wrist";

export const JOINT_LABELS_DE: Record<Joint, string> = {
  shoulder: "Schulter",
  knee: "Knie",
  lower_back: "Unterer Rücken",
  elbow: "Ellenbogen",
  wrist: "Handgelenk",
};

export interface Exercise {
  /** Stabile, sprechende ID (wird in Plänen referenziert, niemals umbenennen). */
  id: string;
  nameDe: string;
  nameEn: string;
  synonyms: string[];
  primary: Muscle[];
  secondary: Muscle[];
  /** Alle benötigten Equipment-Teile (UND-Verknüpfung). */
  equipment: Equipment[];
  pattern: MovementPattern;
  mechanics: "compound" | "isolation";
  category: "strength" | "cardio" | "mobility";
  difficulty: 1 | 2 | 3;
  instructionsDe: string;
  commonMistakesDe: string[];
  alternatives: string[];
  /** Gelenke, die bei dieser Übung typischerweise stärker belastet werden. */
  jointStress: Joint[];
  /** Kleinste sinnvolle Gewichtssteigerung in kg (Gesamtlast bzw. pro Hantel). */
  loadIncrementKg: number;
  /** Zusätzliche Rüstzeit in Minuten (Scheiben laden, Gerät einstellen). */
  setupMinutes: number;
  /** Eignet sich als Hauptübung für Kraftfokus. */
  strengthMain?: boolean;
  /** Abweichender Wiederholungsbereich (z. B. sehr schwere Körpergewichtsübungen). */
  repOverride?: [number, number];
  unilateral?: boolean;
  /**
   * Erfassungsart: "assisted" = eingetragenes Gewicht ist Unterstützung (weniger = schwerer),
   * "time" = Satz wird in Sekunden gehalten statt in Wiederholungen. Fehlt = normale Zusatzlast.
   */
  loadMode?: "assisted" | "time";
}
