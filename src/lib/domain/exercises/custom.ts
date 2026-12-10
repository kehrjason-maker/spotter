import { z } from "zod";
import { MUSCLES, type Muscle } from "../muscles";
import { EQUIPMENT, type Equipment, type Exercise, type MovementPattern } from "./types";

/** Bewegungsmuster, die Nutzer für eigene Übungen wählen können (vereinfacht). */
export const CUSTOM_PATTERNS = [
  { value: "horizontal_push", label: "Drücken (Brust)" },
  { value: "vertical_push", label: "Drücken (über Kopf)" },
  { value: "horizontal_pull", label: "Rudern" },
  { value: "vertical_pull", label: "Ziehen von oben" },
  { value: "squat", label: "Kniebeuge / Beinpresse" },
  { value: "hinge", label: "Hüftbeuge (Kreuzheben)" },
  { value: "lunge", label: "Ausfallschritt / einbeinig" },
  { value: "elbow_flexion", label: "Bizeps" },
  { value: "elbow_extension", label: "Trizeps" },
  { value: "shoulder_abduction", label: "Seitheben" },
  { value: "core_flexion", label: "Bauch" },
  { value: "other", label: "Sonstiges" },
] as const satisfies readonly { value: MovementPattern; label: string }[];

export const customExerciseInput = z.object({
  nameDe: z.string().trim().min(2, "Bitte mindestens 2 Zeichen").max(60, "Höchstens 60 Zeichen"),
  primary: z.array(z.enum(MUSCLES)).min(1, "Bitte mindestens einen Zielmuskel wählen").max(3),
  secondary: z.array(z.enum(MUSCLES)).max(4).default([]),
  equipment: z.array(z.enum(EQUIPMENT)).min(1, "Bitte die Ausstattung wählen").max(4),
  pattern: z.enum(CUSTOM_PATTERNS.map((p) => p.value) as [MovementPattern, ...MovementPattern[]]).default("other"),
  category: z.enum(["strength", "cardio", "mobility"]).default("strength"),
  loadMode: z.enum(["load", "assisted", "time"]).default("load"),
  unilateral: z.boolean().default(false),
  note: z.string().trim().max(1000).optional().transform((v) => (v ? v : null)),
});
export type CustomExerciseInput = z.input<typeof customExerciseInput>;

/** Zeile aus `exercises` (+ Muskel-Zuordnung) für eine eigene Übung. */
export interface CustomExerciseRow {
  id: string;
  name_de: string;
  equipment: string[];
  pattern: string;
  mechanics: "compound" | "isolation";
  category: "strength" | "cardio" | "mobility";
  instructions_de: string | null;
  load_increment_kg: number | string;
  load_mode: "assisted" | "time" | null;
  unilateral: boolean;
  archived_at: string | null;
  exercise_muscles: { muscle_id: string; role: "primary" | "secondary" }[];
}

const isMuscle = (m: string): m is Muscle => (MUSCLES as readonly string[]).includes(m);
const isEquipment = (e: string): e is Equipment => (EQUIPMENT as readonly string[]).includes(e);

export function customRowToExercise(r: CustomExerciseRow): Exercise {
  return {
    id: r.id,
    nameDe: r.name_de,
    nameEn: r.name_de,
    synonyms: [],
    primary: r.exercise_muscles.filter((m) => m.role === "primary").map((m) => m.muscle_id).filter(isMuscle),
    secondary: r.exercise_muscles.filter((m) => m.role === "secondary").map((m) => m.muscle_id).filter(isMuscle),
    equipment: r.equipment.filter(isEquipment),
    pattern: r.pattern as MovementPattern,
    mechanics: r.mechanics,
    category: r.category,
    difficulty: 1,
    instructionsDe: r.instructions_de,
    commonMistakesDe: [],
    alternatives: [],
    jointStress: [],
    loadIncrementKg: Number(r.load_increment_kg),
    setupMinutes: 0.5,
    ...(r.unilateral ? { unilateral: true } : {}),
    ...(r.load_mode ? { loadMode: r.load_mode } : {}),
    source: "custom",
    ...(r.archived_at ? { archived: true as const } : {}),
  };
}

/** Sinnvolle kleinste Steigerung je nach Ausstattung (kg). */
export function defaultIncrement(equipment: Equipment[], loadMode: "load" | "assisted" | "time"): number {
  if (loadMode === "time") return 0;
  if (equipment.includes("machine") || equipment.includes("cable")) return 2.5;
  if (equipment.includes("dumbbell")) return 2;
  if (equipment.includes("kettlebell")) return 4;
  if (equipment.some((e) => e === "barbell" || e === "smith_machine" || e === "ez_bar" || e === "trap_bar")) return 2.5;
  return 1;
}

/** Felder einer eigenen Übung, wie sie gespeichert werden (Formular und automatischer Import). */
export interface CustomExerciseFields {
  nameDe: string;
  equipment: Equipment[];
  pattern: MovementPattern;
  category: "strength" | "cardio" | "mobility";
  loadMode: "load" | "assisted" | "time";
  unilateral: boolean;
  note: string | null;
}

/** Spalten für `exercises` (ohne id/owner_id). */
export function customExerciseColumns(d: CustomExerciseFields) {
  return {
    name_de: d.nameDe,
    name_en: d.nameDe,
    equipment: d.equipment,
    pattern: d.pattern,
    mechanics: d.pattern === "elbow_flexion" || d.pattern === "elbow_extension" || d.pattern === "shoulder_abduction" ? ("isolation" as const) : ("compound" as const),
    category: d.category,
    instructions_de: d.note,
    load_increment_kg: defaultIncrement(d.equipment, d.loadMode),
    load_mode: d.loadMode === "load" ? null : d.loadMode,
    unilateral: d.unilateral,
  };
}

/** Zeilen für `exercise_muscles`; ein Muskel ist nie zugleich primär und sekundär. */
export function customMuscleRows(id: string, primary: readonly string[], secondary: readonly string[]) {
  return [
    ...primary.map((m) => ({ exercise_id: id, muscle_id: m, role: "primary" as const })),
    ...secondary.filter((m) => !primary.includes(m)).map((m) => ({ exercise_id: id, muscle_id: m, role: "secondary" as const })),
  ];
}

export function newCustomId() {
  return `custom_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
}

/** Höchstzahl eigener Übungen je Konto. */
export const MAX_CUSTOM_EXERCISES = 300;

export function isCustomId(id: string) {
  return id.startsWith("custom_");
}

export const CUSTOM_SELECT = "id, name_de, equipment, pattern, mechanics, category, instructions_de, load_increment_kg, load_mode, unilateral, archived_at, exercise_muscles(muscle_id, role)";
