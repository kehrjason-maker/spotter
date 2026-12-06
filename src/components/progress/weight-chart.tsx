"use client";

import dynamic from "next/dynamic";

export interface WeightPoint {
  date: string;
  weight: number;
  trend: number;
}

// Diagrammbibliothek (recharts) erst laden, wenn ein Diagramm angezeigt wird; Platz ist reserviert (kein Layoutsprung).
const Inner = dynamic(() => import("./weight-chart-inner"), { ssr: false, loading: () => <div className="h-56 w-full" aria-hidden /> });

export function WeightChart({ data }: { data: WeightPoint[] }) {
  return <Inner data={data} />;
}
