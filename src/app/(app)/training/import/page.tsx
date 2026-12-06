import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/layout/page";
import { ImportFlow } from "@/components/import/import-flow";
import { SHARE_TOKEN_RE } from "@/lib/domain/import/links";
import type { OptimizeProfile } from "@/lib/domain/import/optimize";
import type { PriorityGroup } from "@/lib/domain/muscles";
import type { Experience, Goal } from "@/lib/domain/training/types";
import { requireUser } from "@/server/auth";
import { getPendingShare } from "@/server/pending-share";
import { getManualContext } from "@/server/plan-actions";

export const metadata = { title: "Trainingsplan importieren" };

async function ImportContent({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { supabase, userId } = await requireUser();
  const [ctx, prefs, goal, active, pending] = await Promise.all([
    getManualContext(),
    supabase.from("training_preferences").select("experience, session_minutes, priorities").eq("user_id", userId).maybeSingle(),
    supabase.from("user_goals").select("primary_goal, secondary_goal").eq("user_id", userId).eq("is_active", true).maybeSingle(),
    supabase.from("training_plans").select("name").eq("user_id", userId).eq("is_active", true).maybeSingle(),
    getPendingShare(),
  ]);
  const profile: OptimizeProfile | null = prefs.data
    ? {
        experience: prefs.data.experience as Experience,
        sessionMinutes: prefs.data.session_minutes,
        priorities: (prefs.data.priorities ?? []) as PriorityGroup[],
        primaryGoal: (goal.data?.primary_goal as Goal) ?? "muscle_gain",
        secondaryGoal: (goal.data?.secondary_goal as Goal | null) ?? null,
      }
    : null;
  const share = typeof sp.share === "string" && SHARE_TOKEN_RE.test(sp.share) ? sp.share : sp.pending === "1" ? pending : null;
  return <ImportFlow ctx={ctx} profile={profile} activePlanName={active.data?.name ?? null} initialShare={share} />;
}

export default function ImportPage({ searchParams }: PageProps<"/training/import">) {
  return (
    <div className="space-y-4 pt-4">
      <Link href="/training" className="inline-flex items-center gap-1 text-sm text-muted hover:text-text">
        <ArrowLeft className="h-4 w-4" /> Training
      </Link>
      <h1 className="text-[26px] font-semibold tracking-tight">Trainingsplan importieren</h1>
      <Suspense fallback={<PageSkeleton />}>
        <ImportContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
