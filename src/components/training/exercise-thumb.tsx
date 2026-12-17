import { cn } from "@/lib/cn";
import type { Exercise } from "@/lib/domain/exercises/types";
import type { Muscle } from "@/lib/domain/muscles";
import type { MuscleLevel } from "@/lib/domain/training/muscle-map";
import { AnatomyThumbnail, type ExtraRegion } from "./muscle-map";

const extraRegions = new Map<string, ExtraRegion>([
  ["hip_flexor_stretch", "hip"],
  ["thoracic_rotation", "thoracic"],
  ["isometric_neck_exercise_sides", "neck"],
  ["isometric_neck_exercise_front_and_back", "neck"],
  ["neck_smr", "neck"],
  ["lying_face_up_plate_neck_resistance", "neck"],
  ["lying_face_down_plate_neck_resistance", "neck"],
  ["seated_head_harness_neck_resistance", "neck"],
  ["side_neck_stretch", "neck"],
  ["chin_to_chest_stretch", "neck"],
]);

const SIZES = {
  xs: "size-9 rounded-lg",
  sm: "size-11 rounded-xl p-px",
  lg: "size-24 rounded-2xl p-1.5",
} as const;

export function ExerciseThumb({ exercise, size = "sm", className }: { exercise: Exercise | undefined | null; size?: keyof typeof SIZES; className?: string }) {
  const levels = new Map<Muscle, MuscleLevel>();
  for (const muscle of exercise?.secondary ?? []) levels.set(muscle, "secondary");
  for (const muscle of exercise?.primary ?? []) levels.set(muscle, "primary");
  return (
    <span className={cn("block shrink-0 overflow-hidden bg-surface-2", SIZES[size], className)} aria-hidden>
      <AnatomyThumbnail levels={levels} extra={exercise ? extraRegions.get(exercise.id) : undefined} />
    </span>
  );
}
