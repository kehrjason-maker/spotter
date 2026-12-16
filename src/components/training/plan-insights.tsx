import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatNumberDe } from "@/lib/dates";
import { MUSCLE_LABELS_DE, type Muscle } from "@/lib/domain/muscles";
import type { DaySummary } from "@/lib/domain/training/summary";
import { displayedPlanIssues } from "@/lib/domain/training/equipment";
import { explainPlan, NOTE_LABELS_DE } from "@/lib/domain/training/explain";
import type { ActivePlan } from "@/server/queries";

/**
 * Hintergrund eines Plans: Wochenvolumen je Muskel und „Warum dieser Plan?“.
 * Steht auf der Planseite, damit die Trainingsübersicht kurz bleibt.
 */
export function PlanInsights({
  plan,
  equipmentAssumed,
  priorities,
  summaries,
}: {
  plan: ActivePlan;
  equipmentAssumed: boolean;
  priorities: Set<string | null>;
  summaries: DaySummary[];
}) {
  const explanation = explainPlan({
    source: plan.source,
    split: plan.version.split,
    generatorInput: plan.version.generator_input,
    rationale: plan.version.rationale,
    issues: displayedPlanIssues(plan.version.issues ?? [], equipmentAssumed),
    dayMinutes: summaries.map((s) => s.minutes),
    hasPriorityExercises: plan.version.training_days.some((d) => d.planned_exercises.some((e) => e.is_priority)),
    frequencies: (plan.version.volume ?? []).filter((v) => v.directSets > 0).map((v) => v.frequency),
  });
  const plannedSets = summaries.reduce((n, s) => n + s.workingSets, 0);
  const volume = [...(plan.version.volume ?? [])]
    .filter((v) => v.targetSets > 0 || v.effectiveSets > 0)
    .sort((a, b) => Number(priorities.has(b.muscle)) - Number(priorities.has(a.muscle)) || b.effectiveSets - a.effectiveSets);
  return (
    <div className="space-y-2">
      {volume.length ? (
        <details className="group rounded-card bg-surface px-4 py-1">
          <summary className="flex h-11 cursor-pointer list-none items-center justify-between text-sm font-medium [&::-webkit-details-marker]:hidden">
            <span>
              Wochenvolumen <span className="sr-only">· {plannedSets} geplante Arbeitssätze</span>
            </span>
            <ChevronDown className="h-4 w-4 text-muted transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <p className="mb-3 text-[13px] text-muted">
            Belastung je Muskel: Sätze als Hauptmuskel zählen voll, als Hilfsmuskel halb (übliche Näherung). Weil eine Übung mehrere Muskeln trainiert, ist die
            Summe größer als die {plannedSets} Arbeitssätze.
          </p>
          <ul className="space-y-2.5 pb-3">
            {volume.map((v) => {
              const indirect = Math.max(0, Math.round((v.effectiveSets - v.directSets) * 2 * 10) / 10);
              return (
                <li key={v.muscle} className="grid grid-cols-[8.5rem_1fr_auto] items-center gap-3 text-sm">
                  <span className={cn("truncate", priorities.has(v.muscle) && "font-semibold")}>{MUSCLE_LABELS_DE[v.muscle as Muscle] ?? v.muscle}</span>
                  <span className="h-2 overflow-hidden rounded-full bg-surface-2">
                    <span
                      className={cn("block h-full rounded-full", priorities.has(v.muscle) ? "bg-primary" : "bg-muted/60")}
                      style={{ width: `${Math.min(100, (v.effectiveSets / 22) * 100)}%` }}
                    />
                  </span>
                  <span className="text-right text-[13px] tabular text-muted">
                    <span className="text-text">{formatNumberDe(v.directSets)}</span>
                    {indirect ? ` +${formatNumberDe(indirect, Number.isInteger(indirect) ? 0 : 1)} ind.` : ""}
                  </span>
                </li>
              );
            })}
          </ul>
        </details>
      ) : null}

      <details className="group rounded-card bg-surface px-4 py-1">
        {/* Höchstens drei Kernaussagen; alles Weitere eingeklappt. */}
        <summary className="flex h-11 cursor-pointer list-none items-center justify-between text-sm font-medium [&::-webkit-details-marker]:hidden">
          Warum dieser Plan?
          <ChevronDown className="h-4 w-4 text-muted transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <ul className="space-y-2 text-[14px]">
          {explanation.highlights.map((h) => (
            <li key={h} className="flex gap-2">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
              <span>{h}</span>
            </li>
          ))}
        </ul>
        {explanation.notes.length ? (
          <ul className="mt-3 space-y-1.5 text-[13px]">
            {explanation.notes.map((n) => (
              <li key={n.text} className="flex gap-2">
                <span className={cn("shrink-0 font-medium", n.kind === "unmet" || n.kind === "warning" ? "text-warning" : "text-muted")}>
                  {NOTE_LABELS_DE[n.kind]}:
                </span>
                <span className="text-muted">{n.text}</span>
              </li>
            ))}
          </ul>
        ) : null}
        {explanation.details.length ? (
          <details className="mt-2 pb-2">
            <summary className="flex h-10 cursor-pointer list-none items-center text-[13px] text-muted hover:text-text [&::-webkit-details-marker]:hidden">
              Weitere Details
            </summary>
            <ul className="space-y-1.5 text-[13px] text-muted">
              {explanation.details.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </details>
        ) : null}
      </details>
    </div>
  );
}
