import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/layout/page";
import { PlanBuilder } from "@/components/training/plan-builder";
import type { ManualDay } from "@/lib/domain/training/manual";
import { requireUser } from "@/server/auth";
import { getManualContext } from "@/server/plan-actions";
import { getActivePlan, getPlanById } from "@/server/queries";
import { notFound, redirect } from "next/navigation";
import { cleanPlanName } from "@/lib/domain/training/plan-info";

export const metadata = { title: "Plan bearbeiten" };

async function BuilderContent({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { supabase, userId } = await requireUser();
  // Alter Link „Plan anpassen“ (?from=active) führt jetzt zum Bearbeiten des aktiven Plans.
  if (sp.from === "active") {
    const active = await getActivePlan(supabase, userId);
    redirect(active ? `/training/builder?plan=${active.id}` : "/training/builder");
  }
  const planId = typeof sp.plan === "string" && /^[0-9a-f-]{36}$/i.test(sp.plan) ? sp.plan : null;
  const [ctx, plan] = await Promise.all([getManualContext(), planId ? getPlanById(supabase, userId, planId) : Promise.resolve(null)]);
  if (planId && !plan) notFound();
  const days: ManualDay[] = plan
    ? plan.version.training_days.map((d) => ({
        continuesDayId: d.id,
        name: d.name,
        weekday: d.weekday,
        exercises: d.planned_exercises.map((p) => ({
          exerciseId: p.exercise_id,
          sets: p.sets,
          repMin: p.rep_min,
          repMax: p.rep_max,
          targetRir: p.target_rir === null ? 2 : Number(p.target_rir),
          restSeconds: p.rest_seconds,
          warmupSets: p.warmup_sets,
          supersetGroup: p.superset_group,
          isPriority: p.is_priority,
          notes: p.notes,
          setStyle: p.set_style ?? "straight",
          startWeightKg: p.start_weight_kg ?? null,
        })),
      }))
    : [{ name: "Tag 1", weekday: 0, exercises: [] }];
  // Eigener key: Next.js behält den Zustand besuchter Seiten; beim Anpassen eines anderen Plans neu beginnen.
  // Bearbeiten ändert den bestehenden Plan (im Hintergrund als neue Version), ohne „(angepasst)“ am Namen.
  return (
    <>
      <h1 className="text-[26px] font-semibold tracking-tight">{plan ? "Plan bearbeiten" : "Neuer Plan"}</h1>
      {plan ? <p className="text-[14px] text-muted">Änderungen gelten ab deinem nächsten Training. Abgeschlossene Trainings und Rekorde bleiben unverändert.</p> : null}
      <PlanBuilder
        key={plan ? `${plan.id}:${plan.version.version}` : "new"}
        initial={{ name: plan ? cleanPlanName(plan.name) : "Mein eigener Plan", days }}
        ctx={ctx}
        mode={plan ? { kind: "edit", planId: plan.id, expectedVersion: plan.version.version, isActive: Boolean(plan.is_active) } : { kind: "new" }}
        userId={userId}
      />
    </>
  );
}

export default function BuilderPage({ searchParams }: PageProps<"/training/builder">) {
  return (
    <div className="space-y-4 pt-4">
      <Link href="/training" className="inline-flex h-10 items-center gap-1 text-sm text-muted hover:text-text">
        <ArrowLeft className="h-4 w-4" /> Training
      </Link>
      <Suspense fallback={<PageSkeleton />}>
        <BuilderContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
