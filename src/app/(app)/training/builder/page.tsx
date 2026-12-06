import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/layout/page";
import { PlanBuilder } from "@/components/training/plan-builder";
import type { ManualDay } from "@/lib/domain/training/manual";
import { requireUser } from "@/server/auth";
import { getManualContext } from "@/server/plan-actions";
import { getActivePlan } from "@/server/queries";

export const metadata = { title: "Eigener Plan" };

async function BuilderContent({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { supabase, userId } = await requireUser();
  const fromActive = sp.from === "active";
  const [ctx, plan] = await Promise.all([getManualContext(), fromActive ? getActivePlan(supabase, userId) : Promise.resolve(null)]);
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
        })),
      }))
    : [{ name: "Tag 1", weekday: 0, exercises: [] }];
  // Eigener key: Next.js behält den Zustand besuchter Seiten; beim Anpassen eines anderen Plans neu beginnen.
  return <PlanBuilder key={plan ? `${plan.id}:${plan.version.version}` : "new"} initial={{ name: plan ? `${plan.name} (angepasst)`.slice(0, 80) : "Mein eigener Plan", days }} ctx={ctx} fromActive={fromActive} userId={userId} />;
}

export default function BuilderPage({ searchParams }: PageProps<"/training/builder">) {
  return (
    <div className="space-y-4 pt-4">
      <Link href="/training" className="inline-flex items-center gap-1 text-sm text-muted hover:text-text">
        <ArrowLeft className="h-4 w-4" /> Training
      </Link>
      <h1 className="text-[26px] font-semibold tracking-tight">Eigener Plan</h1>
      <Suspense fallback={<PageSkeleton />}>
        <BuilderContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
