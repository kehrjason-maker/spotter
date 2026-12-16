import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/layout/page";
import { ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { ActivatePlan, PlanMenu } from "@/components/training/plan-actions";
import { PlanSummary, planCardData } from "@/components/training/plan-card";
import { StartWorkoutButton } from "@/components/workout/start-button";
import { WEEKDAY_LONG_DE, todayInZone } from "@/lib/dates";
import { buildPlanTemplates, getTrainingContext } from "@/server/workout-queries";
import { daySummaryText } from "@/lib/domain/training/summary";
import { requireUser } from "@/server/auth";
import { exerciseLookup, getCustomExercises } from "@/server/custom-exercises";
import { getActivePlan, getPlanById, getProfile } from "@/server/queries";
import { ExerciseThumb } from "@/components/training/exercise-thumb";
import { PlanInsights } from "@/components/training/plan-insights";

export const metadata = { title: "Plan" };

async function PlanContent({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase, userId } = await requireUser();
  const [plan, active, profile, custom, context] = await Promise.all([
    getPlanById(supabase, userId, id),
    getActivePlan(supabase, userId),
    getProfile(supabase, userId),
    getCustomExercises(supabase, userId),
    getTrainingContext(supabase, userId),
  ]);
  if (!plan) notFound();
  const tz = profile?.timezone ?? "Europe/Berlin";
  // Aktiver Plan: jede Einheit direkt startbar (gleiche Vorlagen wie auf „Training“).
  const templates = plan.is_active ? await buildPlanTemplates(supabase, userId, plan.version.training_days, plan.version.id, todayInZone(tz), context) : null;
  const lookup = exerciseLookup(custom);
  const data = planCardData(plan, lookup, tz);
  const ref = { id: plan.id, name: plan.name, isActive: Boolean(plan.is_active), archived: Boolean(plan.archived_at) };
  return (
    <div className="space-y-6">
      {sp.copied === "1" ? <Notice tone="success">Kopie gespeichert. Sie ist nicht aktiv, bis du sie aktivierst.</Notice> : null}
      {sp.saved === "1" ? <Notice tone="success">Plan gespeichert. Dein aktiver Plan ist unverändert.</Notice> : null}
      {sp.saved === "import" ? (
        <Notice tone="success">{plan.is_active ? "Plan importiert. Er ist dein aktiver Plan." : "Plan importiert und gespeichert. Er ist noch nicht aktiv; dein aktiver Plan bleibt unverändert, bis du hier aktivierst."}</Notice>
      ) : null}
      {sp.saved === "edit" ? <Notice tone="success">Änderungen gespeichert. Abgeschlossene Trainings bleiben unverändert.</Notice> : null}
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="mb-1 text-[12px] font-semibold uppercase tracking-wide text-muted">
            {plan.is_active ? <span className="text-primary">Aktiver Plan</span> : plan.archived_at ? "Archiviert" : "Gespeichert, nicht aktiv"}
          </p>
          <PlanSummary plan={plan} data={data} nameAs="h1" />
        </div>
        <PlanMenu plan={ref} />
      </div>

      <div className="flex flex-col gap-2">
        {!plan.is_active ? <ActivatePlan plan={ref} current={active ? { name: active.name } : null} /> : null}
        <ButtonLink href={`/training/builder?plan=${plan.id}`} variant="secondary" className={plan.is_active ? "w-full" : undefined}>
          Plan bearbeiten
        </ButtonLink>
      </div>

      <PlanInsights
        plan={plan}
        equipmentAssumed={Boolean(context?.equipmentAssumed)}
        priorities={new Set(plan.version.training_days.flatMap((d) => d.planned_exercises.filter((e) => e.is_priority).map((e) => e.target_muscle)))}
        summaries={data.summaries}
      />

      <section aria-label="Trainingstage">
        <ol className="space-y-3">
          {plan.version.training_days.map((d, i) => (
            <li key={d.id} className="rounded-card bg-surface p-4">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-[16px] font-semibold">{d.name}</h2>
                <span className="shrink-0 text-[13px] text-muted">{d.weekday !== null ? WEEKDAY_LONG_DE[d.weekday] : "Flexibel"}</span>
              </div>
              <p className="text-[13px] text-muted tabular">{daySummaryText(data.summaries[i])}</p>
              {templates?.get(d.id) ? (
                <div className="mt-3">
                  <StartWorkoutButton template={templates.get(d.id)!} label={`${d.name} starten`} variant="secondary" size="sm" />
                </div>
              ) : null}
              <ul className="mt-2 space-y-1.5">
                {d.planned_exercises.map((e) => (
                  <li key={e.id} className="flex items-center gap-3 text-[14px]">
                    <ExerciseThumb exercise={lookup(e.exercise_id)} size="xs" />
                    <span className="min-w-0 flex-1 truncate">{lookup(e.exercise_id)?.nameDe ?? e.exercise_id}</span>
                    <span className="shrink-0 text-muted tabular">
                      {e.sets} × {e.rep_min === e.rep_max ? e.rep_min : `${e.rep_min}–${e.rep_max}`}
                    </span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

export default function PlanPage({ params, searchParams }: PageProps<"/training/plans/[id]">) {
  return (
    <div className="space-y-4 pt-4">
      <Link href="/training/plans" className="inline-flex h-10 items-center gap-1 text-sm text-muted hover:text-text">
        <ArrowLeft className="h-4 w-4" /> Meine Pläne
      </Link>
      <Suspense fallback={<PageSkeleton withTitle={false} />}>
        <PlanContent params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
