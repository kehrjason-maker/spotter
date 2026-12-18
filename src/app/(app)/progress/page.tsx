import { FreshOnReturn } from "@/components/layout/fresh-on-return";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton, TabHeader } from "@/components/layout/page";
import { QuickLinks } from "@/components/ui/quick-links";
import { ChevronDown, History, Search, Target } from "lucide-react";
import { WeightChart } from "@/components/progress/weight-chart";
import { WeightEntry } from "@/components/progress/weight-entry";
import { ProgressTabs } from "@/components/progress/progress-tabs";
import { WeightList } from "@/components/progress/weight-list";
import { WeeklyReportCard } from "@/components/progress/weekly-report";
import { Card, SectionTitle } from "@/components/ui/card";
import { weeklyTrendChange, weightTrend } from "@/lib/domain/nutrition/adaptive";
import { addDays, formatDateDe, formatNumberDe, todayInZone, weekStart } from "@/lib/dates";
import { requireUserInPrivateCache } from "@/server/auth";
import { cacheLife } from "next/cache";
import { TAB_CACHE } from "@/lib/tab-cache";
import { UrlVariant } from "@/components/layout/url-variant";
import { early } from "@/server/parallel";
import { getProfile, getWeightLogs } from "@/server/queries";
import { getWeeklyReport, type ReportPeriod } from "@/server/report-queries";
import { getProgressOverview } from "@/server/progress-queries";
import { exerciseLookup, getCustomExercises } from "@/server/custom-exercises";
import { StrengthCard } from "@/components/progress/strength-card";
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
  const overviewP = early(getProgressOverview(supabase, userId, today));
  const logsP = early(getWeightLogs(supabase, userId, addDays(today, -365)));
  // Der Wochenrückblick lädt parallel und braucht die Gewichte erst am Ende.
  const [logs, report, overview, custom] = await Promise.all([logsP, getWeeklyReport(supabase, userId, period, logsP, profile.timezone), overviewP, customP]);
  const lookup = exerciseLookup(custom);
  const exName = (id: string) => lookup(id)?.nameDe ?? id;
  const trend = weightTrend(logs.map((l) => ({ date: l.measured_on, weightKg: l.weight_kg })));
  const chart = trend.map((t) => ({ date: t.date, weight: t.weightKg as number, trend: t.trendKg }));
  const change = weeklyTrendChange(trend, 14);
  const first = trend[0];
  const last = trend.at(-1);

  const latest = logs.at(-1) ?? null;

  const strength = (
    <div className="space-y-4">
      {/* Blickfang: der wichtigste Krafttrend */}
      <StrengthCard rows={overview.strength} weeks={overview.weeks} name={exName} exercise={lookup} />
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

      <Card>
        <SectionTitle>Verlauf</SectionTitle>
        {chart.length >= 1 ? (
          <>
            <div className="mb-2 grid grid-cols-3 gap-3">
              <Kpi label="Trend aktuell" value={last ? `${formatNumberDe(last.trendKg, 1)} kg` : "–"} />
              <Kpi
                label="pro Woche"
                value={change === null ? "–" : `${change > 0 ? "+" : ""}${formatNumberDe(change, 2)} kg`}
                hint={change === null ? "ab 14 Tagen" : undefined}
              />
              <Kpi
                label="seit Start"
                value={first && last ? `${last.trendKg - first.trendKg > 0 ? "+" : ""}${formatNumberDe(last.trendKg - first.trendKg, 1)} kg` : "–"}
              />
            </div>
            <WeightChart data={chart} />
            <p className="mt-2 text-[12px] text-muted">
              {chart.length === 1 ? "Ab der zweiten Messung siehst du die Kurve." : "Grün · Gewichtstrend  /  Grau · Messungen"}
            </p>
          </>
        ) : (
          <p className="text-sm text-muted">Mit dem ersten Eintrag startet hier der Verlauf.</p>
        )}
      </Card>

      {/* Immer sichtbar, damit „Rückgängig“ auch nach dem Löschen des letzten Eintrags erreichbar bleibt. */}
      <Card>
        <SectionTitle>Einträge</SectionTitle>
        <WeightList
          items={[...logs]
            .reverse()
            .slice(0, 120)
            .map((l) => ({
              id: l.id,
              date: l.measured_on,
              label: formatDateDe(l.measured_on, { weekday: "short", day: "numeric", month: "short", year: "numeric" }),
              weight: formatNumberDe(l.weight_kg, 1),
            }))}
        />
      </Card>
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

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div>
      <p className="text-lg font-semibold tabular">{value}</p>
      <p className="text-[12px] text-muted">{hint ? `${label} (${hint})` : label}</p>
    </div>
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
