import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageHeader, PageSkeleton } from "@/components/layout/page";
import { WeightChart } from "@/components/progress/weight-chart";
import { WeightForm } from "@/components/progress/weight-form";
import { WeightList } from "@/components/progress/weight-list";
import { Card, SectionTitle } from "@/components/ui/card";
import { weeklyTrendChange, weightTrend } from "@/lib/domain/nutrition/adaptive";
import { addDays, formatDateDe, formatNumberDe, todayInZone } from "@/lib/dates";
import { requireUser } from "@/server/auth";
import { getProfile, getWeightLogs } from "@/server/queries";

export const metadata = { title: "Fortschritt" };

async function ProgressContent() {
  const { supabase, userId } = await requireUser();
  const profile = await getProfile(supabase, userId);
  if (!profile?.onboarding_completed_at) redirect("/onboarding");
  const today = todayInZone(profile.timezone);
  const logs = await getWeightLogs(supabase, userId, addDays(today, -365));
  const trend = weightTrend(logs.map((l) => ({ date: l.measured_on, weightKg: l.weight_kg })));
  const chart = trend.map((t) => ({ date: t.date, weight: t.weightKg as number, trend: t.trendKg }));
  const change = weeklyTrendChange(trend, 14);
  const first = trend[0];
  const last = trend.at(-1);

  return (
    <>
      <div className="space-y-4">
        <Card id="weight">
          <SectionTitle>Körpergewicht</SectionTitle>
          {chart.length >= 2 ? (
            <>
              <div className="mb-2 grid grid-cols-3 gap-3">
                <Kpi label="Trend aktuell" value={last ? `${formatNumberDe(last.trendKg, 1)} kg` : "–"} />
                <Kpi label="pro Woche" value={change === null ? "–" : `${change > 0 ? "+" : ""}${formatNumberDe(change, 2)} kg`} hint={change === null ? "ab 14 Tagen" : undefined} />
                <Kpi label="seit Start" value={first && last ? `${last.trendKg - first.trendKg > 0 ? "+" : ""}${formatNumberDe(last.trendKg - first.trendKg, 1)} kg` : "–"} />
              </div>
              <WeightChart data={chart} />
              <p className="mt-2 text-[12px] text-muted">Linie: geglätteter Trend. Punkte: einzelne Messungen. Tägliche Schwankungen durch Wasser und Verdauung sind normal.</p>
            </>
          ) : (
            <p className="mb-3 text-sm text-muted">Ab zwei Einträgen siehst du hier deinen Verlauf und den geglätteten Trend.</p>
          )}
          <div className="mt-4">
            <WeightForm withDate today={today} />
          </div>
        </Card>

        {logs.length ? (
          <Card>
            <SectionTitle>Einträge</SectionTitle>
            <WeightList
              items={[...logs]
                .reverse()
                .slice(0, 30)
                .map((l) => ({ id: l.id, date: l.measured_on, label: formatDateDe(l.measured_on, { weekday: "short", day: "numeric", month: "short", year: "numeric" }), weight: formatNumberDe(l.weight_kg, 1) }))}
            />
          </Card>
        ) : null}

        <p className="px-1 text-[13px] text-muted">Kraftentwicklung, Rekorde und Trainingsstatistiken erscheinen hier, sobald du Workouts trackst.</p>
      </div>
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

export default function ProgressPage() {
  return (
    <>
      <PageHeader title="Fortschritt" />
      <Suspense fallback={<PageSkeleton withTitle={false} />}>
        <ProgressContent />
      </Suspense>
    </>
  );
}
