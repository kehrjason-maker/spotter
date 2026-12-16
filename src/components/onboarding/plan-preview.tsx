"use client";

import { MuscleMap } from "@/components/training/muscle-map";
import { Notice } from "@/components/ui/notice";
import { WEEKDAY_SHORT_DE, countDe } from "@/lib/dates";
import { getExercise } from "@/lib/domain/exercises/catalog";
import { muscleLevels, muscleLoad, rankedMuscles } from "@/lib/domain/training/muscle-map";
import type { GeneratedPlan } from "@/lib/domain/training/types";
import { ExerciseThumb } from "@/components/training/exercise-thumb";

/**
 * Vorschau des erzeugten Plans – wird angezeigt, bevor der Plan gespeichert und aktiviert wird.
 * `detailed`: zusätzlich Wochenkennzahlen, Muskelkarte der ganzen Woche und die Begründung (Plan generieren).
 */
export function PlanPreview({ plan, detailed = false }: { plan: GeneratedPlan; detailed?: boolean }) {
  const warnings = plan.issues;
  const weekSets = plan.days.reduce((n, d) => n + d.exercises.reduce((m, e) => m + e.sets, 0), 0);
  const avgMinutes = plan.days.length ? Math.round(plan.days.reduce((n, d) => n + d.estimatedMinutes, 0) / plan.days.length / 5) * 5 : 0;
  const load = detailed ? muscleLoad(plan.days.flatMap((d) => d.exercises), getExercise) : null;
  return (
    <section aria-label="Vorschau deines Plans" className="space-y-3">
      <h3 className="text-[13px] font-semibold uppercase tracking-wide text-muted">Vorschau deines Plans</h3>
      {detailed && load ? (
        <>
          <dl className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-surface px-2 py-2.5">
              <dt className="text-[12px] text-muted">Tage</dt>
              <dd className="text-[20px] font-bold tabular">{plan.days.length}</dd>
            </div>
            <div className="rounded-xl bg-surface px-2 py-2.5">
              <dt className="text-[12px] text-muted">Sätze/Woche</dt>
              <dd className="text-[20px] font-bold tabular">{weekSets}</dd>
            </div>
            <div className="rounded-xl bg-surface px-2 py-2.5">
              <dt className="text-[12px] text-muted">Ø Dauer</dt>
              <dd className="text-[20px] font-bold tabular">
                ~{avgMinutes}
                <span className="text-[13px] font-medium text-muted"> min</span>
              </dd>
            </div>
          </dl>
          <MuscleMap levels={muscleLevels(load)} legend={rankedMuscles(load)} />
        </>
      ) : null}
      {plan.days.map((d) => (
        <div key={d.key} className="rounded-card bg-surface p-3">
          <p className="flex items-baseline justify-between gap-2">
            <span className="font-semibold">
              {d.weekday !== null ? `${WEEKDAY_SHORT_DE[d.weekday]} · ` : ""}
              {d.name}
            </span>
            <span className="text-[13px] text-muted tabular">
              {detailed ? `${countDe(d.exercises.length, "Übung", "Übungen")} · ` : ""}ca. {d.estimatedMinutes} Min.
            </span>
          </p>
          <ol className="mt-1.5 space-y-0.5 text-sm">
            {d.exercises.map((e, i) => (
              <li key={`${e.exerciseId}-${i}`} className="flex items-center gap-2.5">
                <ExerciseThumb exercise={getExercise(e.exerciseId)} size="xs" />
                <span className="min-w-0 flex-1 truncate">
                  {getExercise(e.exerciseId)?.nameDe ?? e.exerciseId}
                  {detailed && e.isPriority ? <span className="ml-1.5 text-[12px] font-semibold text-primary">Priorität</span> : null}
                </span>
                <span className="shrink-0 text-muted tabular">
                  {e.sets} × {e.repMin}–{e.repMax}
                </span>
              </li>
            ))}
          </ol>
        </div>
      ))}
      {detailed && plan.rationale.length ? (
        <details className="rounded-card bg-surface px-4 py-3 text-sm">
          <summary className="cursor-pointer font-medium">Warum dieser Plan?</summary>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-muted">
            {plan.rationale.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </details>
      ) : null}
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
