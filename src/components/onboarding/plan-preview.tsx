"use client";

import { Notice } from "@/components/ui/notice";
import { WEEKDAY_SHORT_DE } from "@/lib/dates";
import { getExercise } from "@/lib/domain/exercises/catalog";
import type { GeneratedPlan } from "@/lib/domain/training/types";
import { ExerciseThumb } from "@/components/training/exercise-thumb";

/** Vorschau des erzeugten Plans – wird angezeigt, bevor der Plan gespeichert und aktiviert wird. */
export function PlanPreview({ plan }: { plan: GeneratedPlan }) {
  const warnings = plan.issues;
  return (
    <section aria-label="Vorschau deines Plans" className="space-y-3">
      <h3 className="text-[13px] font-semibold uppercase tracking-wide text-muted">Vorschau deines Plans</h3>
      {plan.days.map((d) => (
        <div key={d.key} className="rounded-card bg-surface p-3">
          <p className="flex items-baseline justify-between gap-2">
            <span className="font-semibold">
              {d.weekday !== null ? `${WEEKDAY_SHORT_DE[d.weekday]} · ` : ""}
              {d.name}
            </span>
            <span className="text-[13px] text-muted tabular">ca. {d.estimatedMinutes} Min.</span>
          </p>
          <ol className="mt-1.5 space-y-0.5 text-sm">
            {d.exercises.map((e, i) => (
              <li key={`${e.exerciseId}-${i}`} className="flex items-center gap-2.5">
                <ExerciseThumb exercise={getExercise(e.exerciseId)} size="xs" />
                <span className="min-w-0 flex-1 truncate">{getExercise(e.exerciseId)?.nameDe ?? e.exerciseId}</span>
                <span className="shrink-0 text-muted tabular">
                  {e.sets} × {e.repMin}–{e.repMax}
                </span>
              </li>
            ))}
          </ol>
        </div>
      ))}
      {warnings.length ? (
        <Notice tone="warning">
          <ul className="list-disc space-y-1 pl-4">
            {warnings.map((w) => (
              <li key={w.code + w.message}>{w.message}</li>
            ))}
          </ul>
        </Notice>
      ) : null}
    </section>
  );
}
