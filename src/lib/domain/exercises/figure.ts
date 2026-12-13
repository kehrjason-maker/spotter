import type { Muscle } from "../muscles";
import type { Equipment, Exercise } from "./types";

/**
 * Übungsbild (Piktogramm): welche Haltung, welches Gerät, welche Körperteile hervorgehoben werden.
 *
 * Spotter zeigt eigene, einheitliche Piktogramme statt Fotos: Für die Fotos der Free Exercise DB ist die
 * Herkunft nicht belegt, und Fotos anderer Apps sind urheberrechtlich geschützt. Ein Piktogramm stellt das
 * Bewegungsmuster dar, nicht exakt die einzelne Übung. Übungen ohne zuordenbares Muster (z. B. eigene Übungen
 * mit „Sonstiges“) bekommen eine stehende Figur, an der nur die trainierten Muskelgruppen hervorgehoben sind.
 */

export const FIGURE_POSES = [
  "bench_press",
  "push_up",
  "seated_press",
  "dip",
  "overhead_press",
  "pull_up",
  "bent_row",
  "seated_row",
  "squat",
  "leg_press",
  "hinge",
  "lunge",
  "leg_extension",
  "leg_curl",
  "hip_thrust",
  "adduction",
  "abduction",
  "curl",
  "pushdown",
  "overhead_extension",
  "lateral_raise",
  "front_raise",
  "external_rotation",
  "fly",
  "reverse_fly",
  "shrug",
  "calf_raise",
  "crunch",
  "plank",
  "twist",
  "wrist",
  "carry",
  "overhead_lift",
  "jump",
  "run",
  "bike",
  "rower",
  "foam_roll",
  "stretch_seated",
  "stretch_standing",
  /** Platzhalter: stehende Figur, nur Muskelgruppen hervorgehoben. */
  "muscles",
] as const;
export type FigurePose = (typeof FIGURE_POSES)[number];

export type FigureImplement = "barbell" | "dumbbell" | "kettlebell" | "cable" | "band" | null;

/** Körperteile des Piktogramms, die hervorgehoben werden können. */
export type FigureSegment = "torso" | "upper_arm" | "forearm" | "thigh" | "shin";

export interface ExerciseFigure {
  pose: FigurePose;
  implement: FigureImplement;
  highlight: FigureSegment[];
  /** true = Platzhalter nach Muskelgruppe (kein Bewegungsmuster bekannt). */
  placeholder: boolean;
}

const SEGMENT_OF: Record<Muscle, FigureSegment> = {
  chest: "torso",
  lats: "torso",
  upper_back: "torso",
  lower_back: "torso",
  abs: "torso",
  front_delts: "upper_arm",
  side_delts: "upper_arm",
  rear_delts: "upper_arm",
  biceps: "upper_arm",
  triceps: "upper_arm",
  forearms: "forearm",
  quads: "thigh",
  hamstrings: "thigh",
  glutes: "thigh",
  adductors: "thigh",
  calves: "shin",
};

const SEGMENT_ORDER: FigureSegment[] = ["torso", "upper_arm", "forearm", "thigh", "shin"];

/** Hervorgehobene Körperteile aus den Hauptmuskeln (sortiert, ohne Dubletten). */
export function highlightedSegments(primary: readonly Muscle[]): FigureSegment[] {
  const set = new Set(primary.map((m) => SEGMENT_OF[m]).filter(Boolean));
  return SEGMENT_ORDER.filter((s) => set.has(s));
}

const has = (eq: readonly Equipment[], ...items: Equipment[]) => items.some((i) => eq.includes(i));

export function implementOf(equipment: readonly Equipment[]): FigureImplement {
  if (has(equipment, "barbell", "ez_bar", "smith_machine", "trap_bar")) return "barbell";
  if (has(equipment, "dumbbell")) return "dumbbell";
  if (has(equipment, "kettlebell")) return "kettlebell";
  if (has(equipment, "cable")) return "cable";
  if (has(equipment, "band")) return "band";
  return null;
}

const LOWER: readonly Muscle[] = ["quads", "hamstrings", "glutes", "adductors", "calves"];

/** Wählt die Haltung aus Bewegungsmuster, Ausstattung und (bei Cardio) dem Namen. */
export function poseOf(ex: Pick<Exercise, "pattern" | "equipment" | "primary" | "nameEn" | "category">): FigurePose {
  const eq = ex.equipment;
  const free = has(eq, "barbell", "dumbbell", "ez_bar", "smith_machine", "kettlebell");
  const name = ex.nameEn.toLowerCase();
  switch (ex.pattern) {
    case "horizontal_push":
      if (has(eq, "dip_station")) return "dip";
      if (has(eq, "bench") || free) return "bench_press";
      if (has(eq, "machine", "cable")) return "seated_press";
      return "push_up";
    case "vertical_push":
      return "overhead_press";
    case "vertical_pull":
      return "pull_up";
    case "horizontal_pull":
      return has(eq, "cable", "machine") && !free ? "seated_row" : "bent_row";
    case "squat":
      return has(eq, "machine") && !free ? "leg_press" : "squat";
    case "hinge":
      return "hinge";
    case "lunge":
      return "lunge";
    case "knee_extension":
      return "leg_extension";
    case "knee_flexion":
      return "leg_curl";
    case "hip_extension":
      return "hip_thrust";
    case "hip_adduction":
      return "adduction";
    case "hip_abduction":
      return "abduction";
    case "elbow_flexion":
      return "curl";
    case "elbow_extension":
      if (has(eq, "dip_station")) return "dip";
      return has(eq, "cable", "band") ? "pushdown" : "overhead_extension";
    case "shoulder_abduction":
      return "lateral_raise";
    case "shoulder_flexion":
      return "front_raise";
    case "shoulder_rotation":
      return "external_rotation";
    case "chest_fly":
      return "fly";
    case "rear_delt_fly":
      return "reverse_fly";
    case "shrug":
      return "shrug";
    case "calf_raise":
      return "calf_raise";
    case "core_flexion":
      return "crunch";
    case "core_stability":
      return "plank";
    case "rotation":
      return "twist";
    case "wrist":
      return "wrist";
    case "carry":
      return "carry";
    case "olympic":
      return "overhead_lift";
    case "plyometric":
      return "jump";
    case "cardio":
      if (/bike|bicycl|cycl|spin/.test(name)) return "bike";
      if (/row/.test(name)) return "rower";
      return "run";
    case "mobility":
      if (has(eq, "foam_roller")) return "foam_roll";
      return ex.primary.some((m) => LOWER.includes(m)) ? "stretch_seated" : "stretch_standing";
    default:
      return "muscles";
  }
}

/** Gerät nur zeigen, wo es zur Haltung passt (z. B. kein Gerät beim Dehnen oder Laufen). */
const NO_IMPLEMENT: readonly FigurePose[] = ["run", "bike", "rower", "foam_roll", "stretch_seated", "stretch_standing", "plank", "push_up", "dip", "jump", "leg_extension", "leg_curl", "leg_press", "muscles"];

export function exerciseFigure(ex: Exercise | undefined | null): ExerciseFigure {
  if (!ex) return { pose: "muscles", implement: null, highlight: [], placeholder: true };
  const pose = poseOf(ex);
  return {
    pose,
    implement: NO_IMPLEMENT.includes(pose) ? null : implementOf(ex.equipment),
    highlight: highlightedSegments(ex.primary),
    placeholder: pose === "muscles",
  };
}
