import { cn } from "@/lib/cn";
import type { Exercise } from "@/lib/domain/exercises/types";
import movements from "./movement-images.json";

const poses = new Set(movements);
const variants = new Map([
  ["triceps_pushdown_rope_attachment", "cable_triceps_pushdown"],
  ["front_squat_clean_grip", "front_barbell_squat"],
  ["rope_crunch", "cable_crunch"],
  ["standing_dumbbell_calf_raise", "dumbbell_calf_raise"],
]);

export function exerciseImage(exercise?: Exercise | null) {
  const builtIn = exercise && exercise.source !== "custom";
  const id = builtIn ? variants.get(exercise.id) ?? exercise.id : "";
  if (poses.has(id)) return { name: id, movement: true };
  const muscle = exercise?.primary[0] ?? exercise?.secondary[0];
  let name: string = muscle ?? "neutral";
  if (builtIn) {
    if (id === "hip_flexor_stretch") name = "hip";
    else if (id === "thoracic_rotation") name = "upper_back";
    else if (id === "chin_to_chest_stretch" || (!muscle && id.includes("neck"))) name = "neck";
    else if (exercise.category === "cardio") name = "full";
  }
  return { name, movement: false };
}

const SIZES = {
  xs: "size-9 rounded-lg",
  sm: "size-14 rounded-xl",
  lg: "size-24 rounded-2xl",
  detail: "mx-auto h-[min(36svh,21rem)] w-full rounded-2xl p-3",
} as const;

export function ExerciseThumb({ exercise, size = "sm", className }: { exercise: Exercise | undefined | null; size?: keyof typeof SIZES; className?: string }) {
  const { name, movement } = exerciseImage(exercise);
  const detail = size === "detail";
  return (
    <span className={cn("block shrink-0 overflow-hidden bg-surface-2", SIZES[size], className)}>
      {/* Local, pre-compressed WebP files also work without an image optimization service. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/anatomy/${name}.webp?v=2`}
        alt={detail && exercise ? `${movement ? "Bewegung" : "Muskelansicht"} · ${exercise.nameDe}` : ""}
        className="size-full object-contain"
        loading={detail || size === "lg" ? "eager" : "lazy"}
        decoding="async"
      />
    </span>
  );
}

export function ExerciseIllustration({ exercise }: { exercise: Exercise }) {
  return (
    <figure>
      <ExerciseThumb exercise={exercise} size="detail" />
      <figcaption className="mt-2 text-center text-xs text-muted">
        {exerciseImage(exercise).movement ? "Übungsausführung" : "Muskelansicht"}
      </figcaption>
    </figure>
  );
}
