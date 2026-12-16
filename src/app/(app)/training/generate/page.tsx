import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/layout/page";
import { EMPTY_WIZARD, OnboardingWizard, type WizardState } from "@/components/onboarding/wizard";
import type { Equipment, Joint } from "@/lib/domain/exercises/types";
import type { PriorityGroup } from "@/lib/domain/muscles";
import type { Experience, Goal } from "@/lib/domain/training/types";
import { requireUser } from "@/server/auth";
import { getActiveGoal, getProfile } from "@/server/queries";

export const metadata = { title: "Plan generieren" };

/** Neuer generierter Plan: nur Trainingsangaben, vorbelegt mit den gespeicherten Angaben. */
async function GenerateContent() {
  const { supabase, userId } = await requireUser();
  const profile = await getProfile(supabase, userId);
  if (!profile?.onboarding_completed_at) redirect("/onboarding");
  const [goal, tp] = await Promise.all([getActiveGoal(supabase, userId), supabase.from("training_preferences").select("*").eq("user_id", userId).maybeSingle()]);
  const t = tp.data;
  const initial: WizardState = {
    ...EMPTY_WIZARD,
    primaryGoal: (goal?.primary_goal as Goal) ?? null,
    secondaryGoal: (goal?.secondary_goal as Goal) ?? null,
    experience: (t?.experience as Experience) ?? null,
    daysPerWeek: t?.days_per_week ?? 3,
    sessionMinutes: t?.session_minutes ?? 60,
    preferredWeekdays: t?.preferred_weekdays ?? [],
    location: t?.location ?? "gym",
    equipment: (t?.equipment as Equipment[]) ?? [],
    priorities: (t?.priorities as PriorityGroup[]) ?? [],
    limitations: (t?.limitations as Joint[]) ?? [],
    excludedExerciseIds: t?.excluded_exercise_ids ?? [],
    preferredExerciseIds: t?.preferred_exercise_ids ?? [],
  };
  return <OnboardingWizard initial={initial} isEdit userId={userId} mode="plan" />;
}

export default function GeneratePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <GenerateContent />
    </Suspense>
  );
}
