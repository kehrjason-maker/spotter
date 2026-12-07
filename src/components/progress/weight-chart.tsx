"use client";

import { LineChart } from "@/components/ui/line-chart";

export interface WeightPoint {
  date: string;
  weight: number;
  trend: number;
}

const kg = (v: number) => `${new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 }).format(v)} kg`;

/** Gewichtsverlauf: Linie = geglätteter Trend, Punkte = einzelne Messungen. */
export function WeightChart({ data }: { data: WeightPoint[] }) {
  return (
    <LineChart
      data={data.map((d) => ({ date: d.date, line: d.trend, dot: d.weight }))}
      format={kg}
      lineLabel="Trend"
      dotLabel="Messung"
      area
      height={208}
      unit="kg"
      ariaLabel={`Gewichtsverlauf mit ${data.length} Messungen und geglättetem Trend`}
    />
  );
}
