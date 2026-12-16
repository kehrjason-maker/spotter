import type { Equipment, Joint } from "../exercises/types";
import type { Muscle, PriorityGroup } from "../muscles";

export const GOALS = [
  "muscle_gain",
  "fat_loss",
  "strength",
  "recomposition",
  "maintenance",
  "general_fitness",
  "performance",
] as const;
export type Goal = (typeof GOALS)[number];

export const GOAL_LABELS_DE: Record<Goal, string> = {
  muscle_gain: "Muskelaufbau",
  fat_loss: "Fettabbau",
  strength: "Kraftsteigerung",
  recomposition: "Körperrekomposition",
  maintenance: "Gewicht halten",
  general_fitness: "Allgemeine Fitness",
  performance: "Leistungsfähigkeit",
};

export const EXPERIENCE_LEVELS = ["beginner", "intermediate", "advanced"] as const;
export type Experience = (typeof EXPERIENCE_LEVELS)[number];

export const EXPERIENCE_LABELS_DE: Record<Experience, string> = {
  beginner: "Einsteiger (unter 1 Jahr)",
  intermediate: "Fortgeschritten (1–3 Jahre)",
  advanced: "Erfahren (über 3 Jahre)",
};

export interface TrainingProfile {
  experience: Experience;
  primaryGoal: Goal;
  secondaryGoal?: Goal | null;
  daysPerWeek: number;
  sessionMinutes: number;
  /** 0 = Montag … 6 = Sonntag */
  preferredWeekdays?: number[];
  equipment: Equipment[];
  excludedExerciseIds?: string[];
  preferredExerciseIds?: string[];
  limitations?: Joint[];
  /** Geordnet nach Wichtigkeit, maximal 3. */
  priorities?: PriorityGroup[];
}

export type SplitType = "full_body" | "upper_lower" | "upper_lower_ppl" | "push_pull_legs" | "push_pull" | "custom";

export const SPLIT_LABELS_DE: Record<SplitType, string> = {
  full_body: "Ganzkörper",
  upper_lower: "Oberkörper / Unterkörper",
  upper_lower_ppl: "Oberkörper / Unterkörper + Push / Pull / Beine",
  push_pull_legs: "Push / Pull / Beine",
  push_pull: "Push / Pull",
  custom: "Individuell",
};

export type TrainingStyle = "hypertrophy" | "strength" | "powerbuilding" | "general";

export type DayKind = "full_body" | "upper" | "lower" | "push" | "pull" | "legs";

export interface Prescription {
  sets: number;
  repMin: number;
  repMax: number;
  targetRir: number;
  restSeconds: number;
  warmupSets: number;
}

export interface PlannedExercise extends Prescription {
  exerciseId: string;
  /** Muskel, für den die Übung eingeplant wurde. */
  targetMuscle: Muscle;
  isPriority: boolean;
  notes?: string;
  /** Gruppen-ID für Supersätze (gleiche ID = Supersatz). */
  supersetGroup?: string | null;
  estimatedMinutes: number;
}

export interface PlannedDay {
  key: string;
  name: string;
  kind: DayKind;
  weekday: number | null;
  exercises: PlannedExercise[];
  estimatedMinutes: number;
}

export interface MuscleVolume {
  muscle: Muscle;
  /** Direkte Sätze (Muskel ist primär trainiert). */
  directSets: number;
  /** Indirekte Sätze (Muskel ist sekundär beteiligt), ungewichtet. */
  indirectSets: number;
  /** Effektives Volumen = direkt + 0,5 × indirekt. */
  effectiveSets: number;
  /** Anzahl Tage mit nennenswerter Belastung. */
  frequency: number;
  targetSets: number;
}

export interface PlanIssue {
  severity: "error" | "warning";
  code: string;
  message: string;
  /** Index des betroffenen Trainingstags; fehlt bei planweiten Hinweisen. */
  dayIndex?: number;
}

export interface GeneratedPlan {
  engineVersion: string;
  split: SplitType;
  style: TrainingStyle;
  days: PlannedDay[];
  volume: MuscleVolume[];
  issues: PlanIssue[];
  /** Kurze, regelbasierte Begründungen für den Nutzer. */
  rationale: string[];
}
