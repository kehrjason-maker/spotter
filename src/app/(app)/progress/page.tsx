import { FreshOnReturn } from "@/components/layout/fresh-on-return";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { PageSkeleton, TabHeader } from "@/components/layout/page";
import { QuickLinks } from "@/components/ui/quick-links";
import { ChevronDown, History, Search, Target } from "lucide-react";
import { WeightStats } from "@/components/progress/weight-stats";
import { WeightEntry } from "@/components/progress/weight-entry";
import { ProgressTabs } from "@/components/progress/progress-tabs";
import { WeightList } from "@/components/progress/weight-list";
import { WeeklyReportCard } from "@/components/progress/weekly-report";
import { weeklyTrendChange, weightTrend } from "@/lib/domain/nutrition/adaptive";
import { addDays, formatNumberDe, todayInZone, weekStart } from "@/lib/dates";
import { requireUserInPrivateCache } from "@/server/auth";
import { cacheLife } from "next/cache";
import { TAB_CACHE } from "@/lib/tab-cache";
import { UrlVariant } from "@/components/layout/url-variant";
import { early } from "@/server/parallel";
import { getCurrentNutritionTarget, getProfile, getWeightLogs } from "@/server/queries";
import { rateTone, weightExtremes, weightLogRows } from "@/lib/domain/progress/weight-log";
import { getWeeklyReport, type ReportPeriod } from "@/server/report-queries";
import { getProgressOverview } from "@/server/progress-queries";
import { exerciseLookup, getCustomExercises } from "@/server/custom-exercises";
import { StrengthDashboard } from "@/components/progress/strength-dashboard";
import { ExerciseThumb } from "@/components/training/exercise-thumb";
import { filterGroupsOf, type StrengthExercise } from "@/lib/domain/progress/strength-analysis";
import { loadModeOf } from "@/lib/domain/exercises/load-mode";
import { GoalsCard } from "@/components/progress/goals-card";

export const metadata = { title: "Fortschritt" };

/** Zwischengespeichert (siehe FreshOnReturn). Ohne Parameter: aktuelle Woche. */
async function ProgressContent({ woche, zeitraum }: { woche: string | null; zeitraum: string | null }) {
  "use cache: private";
  cacheLife(TAB_CACHE);
  const { supabase, userId } = await requireUserInPrivateCache();
  const profile = await getProfile(supabase, userId);
  if (!profile?.onboarding_completed_at) redirect("/onboarding");
  const today = todayInZone(profile.timezone);
  const currentMonday = weekStart(today);
  const requested = woche && /^\d{4}-\d{2}-\d{2}$/.test(woche) && !Number.isNaN(Date.parse(woche)) ? weekStart(woche) : null;
  const rangeDays = zeitraum === "30" ? 30 : zeitraum === "90" ? 90 : null;
  // Standard: die aktuelle Woche (neue Einträge sofort sichtbar); künftige Wochen gibt es nicht.
  const monday = requested && requested <= currentMonday ? requested : currentMonday;
  const period: ReportPeriod = rangeDays ? { kind: "days", from: addDays(today, -(rangeDays - 1)), days: rangeDays } : { kind: "week", monday };
  const customP = getCustomExercises(supabase, userId);
  const overviewP = early(getProgressOverview(supabase, userId, today, profile.timezone));
  const logsP = early(getWeightLogs(supabase, userId, addDays(today, -365)));
  // Nur für die Färbung der Wochenrate: geplante Änderung des Ernährungsziels (Abnehmen/Zunehmen/Halten).
  const targetP = early(getCurrentNutritionTarget(supabase, userId, today));
  // Der Wochenrückblick lädt parallel und braucht die Gewichte erst am Ende.
  const [logs, report, overview, custom] = await Promise.all([logsP, getWeeklyReport(supabase, userId, period, logsP, profile.timezone), overviewP, customP]);
  const lookup = exerciseLookup(custom);
  const exName = (id: string) => lookup(id)?.nameDe ?? id;
  const trend = weightTrend(logs.map((l) => ({ date: l.measured_on, weightKg: l.weight_kg })));
  const chart = trend.map((t) => ({ date: t.date, weight: t.weightKg as number, trend: t.trendKg }));
  const change = weeklyTrendChange(trend, 14);
  const last = trend.at(-1);
  const planned = ((await targetP)?.explanation as { plannedWeeklyChangeKg?: unknown } | null)?.plannedWeeklyChangeKg;
  const plannedWeeklyChangeKg = typeof planned === "number" ? planned : null;
  const extremes = weightExtremes(
    logs.map((l) => ({ date: l.measured_on, weightKg: Number(l.weight_kg) })),
    today,
  );
  // Logbuch: Messwert, gleitender Durchschnitt und Wochenrate je Eintrag. `weightTrend` sortiert stabil und
  // lässt nur Werte > 0 zu, daher passen die Einträge Index für Index (auch bei zwei Quellen am selben Tag).
  const validLogs = logs.filter((l) => Number(l.weight_kg) > 0);
  const logRows = weightLogRows(trend)
    .slice(0, 400)
    .map((r, k) => {
      const log = validLogs[validLogs.length - 1 - k];
      return {
        id: log.id,
        date: r.date,
        weight: formatNumberDe(r.weightKg, 1),
        trend: formatNumberDe(r.trendKg, 1),
        weeklyRateKg: r.weeklyRateKg,
        tone: rateTone(r.weeklyRateKg, plannedWeeklyChangeKg),
      };
    });

  const latest = logs.at(-1) ?? null;

  // Kraftanalyse: Einheiten je Übung (Halteübungen ohne Wiederholungen bleiben außen vor), Bilder serverseitig.
  const strengthExercises: StrengthExercise[] = [];
  const thumbs: Record<string, ReactNode> = {};
  for (const [id, sessions] of overview.strength) {
    const ex = lookup(id);
    const mode = ex?.loadMode ?? loadModeOf(id);
    if (mode === "time") continue;
    const kind = mode === "assisted" ? "assisted" : sessions.some((s) => s.sets.some((x) => x.weightKg > 0)) ? "load" : "bodyweight";
    strengthExercises.push({
      id,
      name: exName(id),
      kind,
      groups: filterGroupsOf(ex?.primary ?? []),
      pinned: overview.pinned.has(id),
      sessions: sessions.map((x) => ({ id: x.id, date: x.date, aborted: x.aborted, deload: x.deload, sets: x.sets })),
    });
    thumbs[id] = <ExerciseThumb exercise={ex} />;
  }

  const strength = (
    <div className="space-y-5">
      <StrengthDashboard exercises={strengthExercises} thumbs={thumbs} today={today} />
      <div id="goals" className="scroll-mt-4">
        <GoalsCard goals={overview.goals} available={overview.goalsAvailable} exercises={overview.trainedExerciseIds.map((id) => ({ id, name: exName(id) }))} />
      </div>
      <details id="report" open={Boolean(woche || zeitraum)} className="group scroll-mt-4 border-t border-border pt-2">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between [&::-webkit-details-marker]:hidden">
          <h2 className="text-lg font-bold">Trainingsbericht</h2>
          <ChevronDown size={18} className="transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <WeeklyReportCard report={report} currentMonday={currentMonday} today={today} />
      </details>
      <QuickLinks className="border-t border-border pt-3">
        <Link href="/training/history">
          <History size={17} />
          Trainingsverlauf
        </Link>
        <Link href="/training/exercises">
          <Search size={17} />
          <span className="[overflow-wrap:anywhere]">Übungsbibliothek</span>
        </Link>
      </QuickLinks>
    </div>
  );

  const weight = (
    <div id="weight" className="space-y-4">
      {/* Blickfang: letzter Wert, darunter die Hauptaktion „+ Gewicht eintragen“ */}
      <WeightEntry
        today={today}
        latest={latest ? { kg: Number(latest.weight_kg), date: latest.measured_on } : null}
        note={change !== null ? `Trend ${change > 0 ? "+" : ""}${formatNumberDe(change, 2)} kg pro Woche` : null}
      />

      <WeightStats chart={chart} extremes={extremes} trendKg={last ? last.trendKg : null} weeklyChangeKg={change} />

      {/* Immer sichtbar, damit „Rückgängig“ auch nach dem Löschen des letzten Eintrags erreichbar bleibt. */}
      <section aria-labelledby="weight-log">
        <h2 id="weight-log" className="mb-2 text-lg font-bold">
          Logbuch
        </h2>
        <WeightList items={logRows} />
      </section>
      <Link href="/nutrition/goals" className="flex min-h-11 items-center gap-2 text-[14px] font-medium text-muted hover:text-text">
        <Target size={17} aria-hidden /> Ernährungsziel anpassen
      </Link>
    </div>
  );

  return (
    <>
      <FreshOnReturn renderedAt={new Date().toISOString()} />
      <ProgressTabs strength={strength} weight={weight} />
    </>
  );
}

/** Andere Woche oder Zeitraum über `?woche=` / `?zeitraum=`. */
async function ProgressForUrl({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { woche, zeitraum } = await searchParams;
  return <ProgressContent woche={typeof woche === "string" ? woche : null} zeitraum={typeof zeitraum === "string" ? zeitraum : null} />;
}

export default function ProgressPage({ searchParams }: PageProps<"/progress">) {
  return (
    <>
      <TabHeader eyebrow="Deine Entwicklung" title="Fortschritt" />
      <UrlVariant
        keys={["woche", "zeitraum"]}
        standard={
          <Suspense fallback={<PageSkeleton withTitle={false} />}>
            <ProgressContent woche={null} zeitraum={null} />
          </Suspense>
        }
        url={
          <Suspense fallback={<PageSkeleton withTitle={false} />}>
            <ProgressForUrl searchParams={searchParams} />
          </Suspense>
        }
      />
    </>
  );
}
