"use client";

import { Play } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button, ButtonLink } from "@/components/ui/button";
import type { WorkoutTemplate } from "@/lib/domain/workout/session";
import { startWorkout } from "@/lib/workout/store";
import { useWorkoutStore } from "./use-workout";

/**
 * Startet ein Training aus einer Vorlage – auch offline, da die Vorlage bereits geladen ist.
 * Läuft schon ein Training, wird stattdessen „Fortsetzen" angeboten (nie zwei parallel).
 */
export function StartWorkoutButton({ template, label = "Training starten", spontaneous, size = "md", variant = "primary", hideWhenOtherActive }: { template: WorkoutTemplate; label?: string; spontaneous?: boolean; size?: "md" | "lg" | "sm"; variant?: "primary" | "secondary"; hideWhenOtherActive?: boolean }) {
  const router = useRouter();
  const { active } = useWorkoutStore();
  if (active) {
    const same = Boolean(active.trainingDayId) && active.trainingDayId === template.trainingDayId;
    if (!same && hideWhenOtherActive) return null;
    return (
      <ButtonLink href="/workout" size={size} variant={variant}>
        <Play className="h-4 w-4" />
        {same ? "Training fortsetzen" : `„${active.name}“ fortsetzen`}
      </ButtonLink>
    );
  }
  return (
    <Button
      size={size}
      variant={variant}
      onClick={() => {
        startWorkout(template, { spontaneous });
        router.push("/workout");
      }}
    >
      <Play className="h-4 w-4" />
      {label}
    </Button>
  );
}

/** Hinweis auf ein laufendes Training (z. B. auf „Heute"). */
export function ActiveWorkoutBanner() {
  const { active } = useWorkoutStore();
  if (!active) return null;
  return (
    <ButtonLink href="/workout" className="w-full justify-between" size="md">
      <span className="truncate">Laufendes Training: {active.name}</span>
      <span aria-hidden>→</span>
    </ButtonLink>
  );
}
