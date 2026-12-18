import { redirect } from "next/navigation";
import { Suspense } from "react";
import { OnboardingWizard, type WizardState, EMPTY_WIZARD } from "@/components/onboarding/wizard";
import { PageSkeleton } from "@/components/layout/page";
import { requireUser } from "@/server/auth";
import { getActiveGoal, getProfile } from "@/server/queries";
import type { Equipment, Joint } from "@/lib/domain/exercises/types";
import type { PriorityGroup } from "@/lib/domain/muscles";
import type { Experience, Goal } from "@/lib/domain/training/types";
import type { ActivityLevel } from "@/lib/domain/nutrition/energy";

export const metadata = { title: "Einrichtung" };

async function OnboardingContent({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { supabase, userId } = await requireUser();
  const profile = await getProfile(supabase, userId);
  const isEdit = sp.edit === "1" && Boolean(profile?.onboarding_completed_at);
  if (profile?.onboarding_completed_at && !isEdit) redirect("/training");

  // Neues Konto mit bereits importiertem Plan: Onboarding behält ihn (siehe completeOnboarding).
  const keep = isEdit ? null : (await supabase.from("training_plans").select("name").eq("user_id", userId).eq("is_active", true).maybeSingle()).data;
  let initial: WizardState | undefined;
  if (isEdit && profile) {
    const [goal, tp, np, w] = await Promise.all([
      getActiveGoal(supabase, userId),
      supabase.from("training_preferences").select("*").eq("user_id", userId).maybeSingle(),
      supabase.from("nutrition_preferences").select("*").eq("user_id", userId).maybeSingle(),
      supabase.from("weight_logs").select("weight_kg").eq("user_id", userId).order("measured_on", { ascending: false }).limit(1).maybeSingle(),
    ]);
    const t = tp.data;
    const n = np.data;
    initial = {
      ...EMPTY_WIZARD,
      displayName: profile.display_name ?? "",
      primaryGoal: (goal?.primary_goal as Goal) ?? null,
      secondaryGoal: (goal?.secondary_goal as Goal) ?? null,
      ratePreference: (goal?.rate_preference as WizardState["ratePreference"]) ?? "moderate",
      birthYear: profile.birth_year ? String(profile.birth_year) : "",
      sex: profile.sex,
      heightCm: profile.height_cm ? String(profile.height_cm) : "",
      weightKg: w.data?.weight_kg ? String(w.data.weight_kg) : "",
      bodyFatPct: profile.body_fat_pct ? String(profile.body_fat_pct) : "",
      activityLevel: (profile.activity_level as ActivityLevel) ?? null,
      avgDailySteps: profile.avg_daily_steps ? String(profile.avg_daily_steps) : "",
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
      dietType: n?.diet_type ?? "omnivore",
      allergies: n?.allergies ?? [],
      intolerances: n?.intolerances ?? [],
      mealsPerDay: n?.meals_per_day ?? null,
    };
  }
  return <OnboardingWizard initial={initial} isEdit={isEdit} userId={userId} keepPlanName={keep?.name ?? null} />;
}

export default function OnboardingPage({ searchParams }: PageProps<"/onboarding">) {
  return (
    <Suspense fallback={<div className="mx-auto max-w-md px-5"><PageSkeleton /></div>}>
      <OnboardingContent searchParams={searchParams} />
    </Suspense>
  );
}
