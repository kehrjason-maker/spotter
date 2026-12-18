import { WeightChart, type WeightPoint } from "@/components/progress/weight-chart";
import { cn } from "@/lib/cn";
import { formatNumberDe } from "@/lib/dates";
import { daysAgoText, type WeightExtreme } from "@/lib/domain/progress/weight-log";

/**
 * Statistik der Gewichtsansicht: Verlauf (Linie = gleitender Durchschnitt, Punkte = Messungen) und
 * Kacheln für Höchstwert, Trend, Tiefstwert und Wochenrate. Der letzte Wert steht groß darüber
 * (WeightEntry) und wird hier nicht wiederholt.
 */
export function WeightStats({
  chart,
  extremes,
  trendKg,
  weeklyChangeKg,
}: {
  chart: WeightPoint[];
  extremes: { max: WeightExtreme; min: WeightExtreme } | null;
  trendKg: number | null;
  weeklyChangeKg: number | null;
}) {
  return (
    <section aria-labelledby="weight-stats" className="rounded-card bg-surface p-4">
      <h2 id="weight-stats" className="mb-3 text-[17px] font-semibold">
        Statistik
      </h2>
      {chart.length ? (
        <>
          <WeightChart data={chart} />
          <p className="mt-1 text-[12px] text-muted">
            {chart.length === 1 ? "Ab der zweiten Messung siehst du die Kurve." : "Linie: gleitender Durchschnitt · Punkte: Messungen"}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Tile label="Höchstwert" value={extremes ? kg(extremes.max.kg) : "–"} sub={extremes ? daysAgoText(extremes.max.daysAgo) : null} />
            <Tile label="Tiefstwert" value={extremes ? kg(extremes.min.kg) : "–"} sub={extremes ? daysAgoText(extremes.min.daysAgo) : null} />
            <Tile label="Trend" value={trendKg === null ? "–" : kg(trendKg)} sub="Gleitender Durchschnitt" accent />
            <Tile
              label="Pro Woche"
              value={weeklyChangeKg === null ? "–" : `${weeklyChangeKg > 0 ? "+" : ""}${formatNumberDe(weeklyChangeKg, 2)} kg`}
              sub={weeklyChangeKg === null ? "Ab 14 Tagen Verlauf" : "Letzte 14 Tage"}
            />
          </div>
        </>
      ) : (
        <p className="text-sm text-muted">Mit dem ersten Eintrag startet hier der Verlauf.</p>
      )}
    </section>
  );
}

const kg = (v: number) => `${formatNumberDe(v, 1)} kg`;

function Tile({ label, value, sub, accent }: { label: string; value: string; sub?: string | null; accent?: boolean }) {
  return (
    <div className={cn("rounded-xl px-3 py-2.5", accent ? "bg-primary-soft" : "bg-surface-2")}>
      <p className={cn("text-[11px] font-semibold uppercase tracking-wide", accent ? "text-primary" : "text-muted")}>{label}</p>
      <p className="mt-0.5 text-[22px] font-bold leading-tight tabular">{value}</p>
      {sub ? <p className="text-[12px] text-muted">{sub}</p> : null}
    </div>
  );
}
