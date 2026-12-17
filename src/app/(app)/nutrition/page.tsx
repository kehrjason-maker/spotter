import { FreshOnReturn } from "@/components/layout/fresh-on-return";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { BookOpen } from "lucide-react";
import Link from "next/link";
import { PageSkeleton, TabHeader } from "@/components/layout/page";
import { NutritionOverview } from "@/components/nutrition/overview";
import { UrlVariant } from "@/components/layout/url-variant";
import { cacheLife } from "next/cache";
import { TAB_CACHE } from "@/lib/tab-cache";
import { todayInZone } from "@/lib/dates";
import { requireUserInPrivateCache } from "@/server/auth";
import { early } from "@/server/parallel";
import { getCurrentNutritionTarget, getProfile } from "@/server/queries";
import { adaptiveSuggestion, type AdaptiveSuggestion } from "@/server/adaptive";
import { getEntitlement, hasFeature } from "@/server/entitlements";
import { loadNutritionDay } from "@/server/nutrition-day";
import { AdaptiveAcceptedNote, AdaptiveProposalCard } from "@/components/nutrition/adaptive-card";

export const metadata = { title: "Ernährung" };

const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

/** Ernährungsübersicht eines Tages. Ohne `requestedDate`: heute. Zwischengespeichert, siehe FreshOnReturn. */
async function NutritionContent({ requestedDate }: { requestedDate: string | null }) {
  "use cache: private";
  cacheLife(TAB_CACHE);
  const { supabase, userId } = await requireUserInPrivateCache();
  const entitlementP = early(getEntitlement(supabase, userId));
  const profile = await getProfile(supabase, userId);
  if (!profile?.onboarding_completed_at) redirect("/onboarding");
  const today = todayInZone(profile.timezone);
  const date = requestedDate ?? today;
  const targetP = early(getCurrentNutritionTarget(supabase, userId, date));
  // Vorschlag zum Kalorienziel lädt parallel zum Tag statt danach.
  const adaptiveP: Promise<AdaptiveSuggestion | null> =
    date === today
      ? early(entitlementP.then((e) => (hasFeature(e, "adaptive_nutrition") ? adaptiveSuggestion(supabase, userId, profile, targetP, today) : null)))
      : Promise.resolve(null);
  const [day, target, adaptiveRaw] = await Promise.all([loadNutritionDay(supabase, userId, date, today), targetP, adaptiveP]);
  const adaptive = target ? adaptiveRaw : null;
  const x = (target?.explanation ?? {}) as { adaptive?: { previousKcal?: number; acceptedOn?: string } };
  const acceptedToday = target?.method === "adaptive" && x.adaptive?.acceptedOn === today && typeof x.adaptive.previousKcal === "number";

  return (
    <>
      <FreshOnReturn renderedAt={new Date().toISOString()} />
      {target && (acceptedToday || adaptive?.kind === "suggest") ? (
        <div className="mb-4 space-y-4">
          {acceptedToday ? <AdaptiveAcceptedNote previousKcal={x.adaptive!.previousKcal!} kcal={target.kcal} /> : null}
          {adaptive?.kind === "suggest" ? (
            <AdaptiveProposalCard
              p={{
                currentKcal: target.kcal,
                suggestedKcal: adaptive.result.suggestedTargetKcal!,
                change: adaptive.result.change!,
                estimatedTdee: adaptive.result.estimatedTdee!,
                priorTdee: adaptive.priorTdee,
                avgIntakeKcal: adaptive.result.avgIntakeKcal!,
                trendKgPerWeek: adaptive.result.trendChangeKgPerWeek!,
                loggedDays: adaptive.result.loggedDays,
                windowDays: adaptive.result.windowDays,
                weighIns: adaptive.result.weighIns,
                proteinG: adaptive.macros.proteinG,
                carbsG: adaptive.macros.carbsG,
                fatG: adaptive.macros.fatG,
                limits: adaptive.result.limits,
              }}
            />
          ) : null}
        </div>
      ) : null}
      <NutritionOverview key={date} initial={day} />
    </>
  );
}

/** Anderer Tag über `?date=` (ungültiges Datum: heute). */
async function NutritionForUrl({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { date } = await searchParams;
  return <NutritionContent requestedDate={isDate(date) ? date : null} />;
}

export default function NutritionPage({ searchParams }: PageProps<"/nutrition">) {
  return (
    <>
      <TabHeader
        eyebrow="Tagebuch"
        title="Ernährung"
        action={
          <Link href="/nutrition/recipes" aria-label="Rezepte und Mahlzeiten" className="grid size-11 place-items-center rounded-xl bg-surface text-muted hover:bg-surface-2 hover:text-text">
            <BookOpen className="h-5 w-5" />
          </Link>
        }
      />
      <UrlVariant
        keys={["date"]}
        standard={
          <Suspense fallback={<PageSkeleton withTitle={false} />}>
            <NutritionContent requestedDate={null} />
          </Suspense>
        }
        url={
          <Suspense fallback={<PageSkeleton withTitle={false} />}>
            <NutritionForUrl searchParams={searchParams} />
          </Suspense>
        }
      />
    </>
  );
}
