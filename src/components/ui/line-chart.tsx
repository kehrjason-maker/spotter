"use client";

import { useEffect, useRef, useState } from "react";
import { niceTicks } from "@/lib/chart";

export interface ChartPoint {
  /** ISO-Datum (YYYY-MM-DD oder Zeitstempel) */
  date: string;
  /** Wert der Linie (z. B. geglätteter Trend); null = Lücke */
  line: number | null;
  /** Einzelwert als Punkt (z. B. Messung); optional */
  dot?: number | null;
}

const fmtDate = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "short", timeZone: "UTC" });
const tickFmt = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 });
const dateOf = (d: string) => fmtDate.format(new Date(d.length === 10 ? `${d}T00:00:00Z` : d));

/**
 * Schlankes Liniendiagramm als SVG (ersetzt recharts: kein großes Skript, kein langer Rechenblock
 * beim Öffnen der Seite). Antippen oder Überfahren zeigt den Wert des nächsten Punkts in einer
 * Zeile über dem Diagramm; die Höhe ist fest reserviert (kein Layoutsprung).
 */
export function LineChart({
  data,
  format,
  lineLabel,
  dotLabel,
  area = false,
  height = 192,
  ariaLabel,
  unit,
}: {
  /** Einheit der Werte (y-Achse), z. B. „kg“; wird über dem Diagramm genannt. */
  unit?: string;
  data: ChartPoint[];
  format: (v: number) => string;
  lineLabel: string;
  dotLabel?: string;
  area?: boolean;
  height?: number;
  ariaLabel: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const values = data.flatMap((d) => [d.line, d.dot ?? null]).filter((v): v is number => v !== null);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pad = (hi - lo) * 0.08 || Math.max(1, Math.abs(hi) * 0.02);
  const ticks = niceTicks(lo - pad, hi + pad);
  const yMin = Math.min(lo - pad, ticks[0] ?? lo);
  const yMax = Math.max(hi + pad, ticks.at(-1) ?? hi);
  const left = 40;
  const right = 8;
  const top = 6;
  const bottom = 20;
  const w = Math.max(0, width - left - right);
  const h = height - top - bottom;
  const x = (i: number) => left + (data.length === 1 ? w / 2 : (i / (data.length - 1)) * w);
  const y = (v: number) => top + h - ((v - yMin) / (yMax - yMin || 1)) * h;

  let path = "";
  let started = false;
  data.forEach((d, i) => {
    if (d.line === null) {
      started = false;
      return;
    }
    path += `${started ? "L" : "M"}${x(i).toFixed(1)},${y(d.line).toFixed(1)}`;
    started = true;
  });
  const firstLine = data.findIndex((d) => d.line !== null);
  const lastLine = data.findLastIndex((d) => d.line !== null);
  const areaPath = area && firstLine >= 0 ? `${path}L${x(lastLine).toFixed(1)},${top + h}L${x(firstLine).toFixed(1)},${top + h}Z` : "";
  const xTicks = data.length <= 4 ? data.map((_, i) => i) : [0, Math.round((data.length - 1) / 3), Math.round(((data.length - 1) * 2) / 3), data.length - 1];

  function pick(clientX: number) {
    const r = box.current?.getBoundingClientRect();
    if (!r || data.length === 0) return;
    const rel = (clientX - r.left - left) / (w || 1);
    setActive(Math.max(0, Math.min(data.length - 1, Math.round(rel * (data.length - 1)))));
  }
  const a = active !== null ? data[active] : null;

  return (
    <div>
      <div className="flex h-5 items-baseline justify-between gap-3">
      <p className="min-w-0 truncate text-[13px] text-muted tabular" aria-live="polite">
        {a ? (
          <>
            {dateOf(a.date)}
            {a.dot != null && dotLabel ? ` · ${dotLabel} ${format(a.dot)}` : ""}
            {a.line !== null ? ` · ${lineLabel} ${format(a.line)}` : ""}
          </>
        ) : (
          "Antippen für Einzelwerte"
        )}
      </p>
      {unit ? <p className="shrink-0 text-[12px] text-muted">Werte in {unit}</p> : null}
      </div>
      <div
        ref={box}
        style={{ height }}
        className="w-full touch-pan-y select-none"
        role="img"
        aria-label={ariaLabel}
        onPointerDown={(e) => pick(e.clientX)}
        onPointerMove={(e) => (e.pointerType === "mouse" || e.buttons ? pick(e.clientX) : undefined)}
        onPointerLeave={(e) => (e.pointerType === "mouse" ? setActive(null) : undefined)}
      >
        {width > 0 ? (
          <svg width={width} height={height} className="block overflow-visible" aria-hidden>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={left} x2={width - right} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeWidth={1} />
                <text x={left - 6} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--text-muted)">
                  {tickFmt.format(t)}
                </text>
              </g>
            ))}
            {xTicks.map((i, k) => (
              <text key={i} x={x(i)} y={height - 4} fontSize={11} fill="var(--text-muted)" textAnchor={k === 0 ? "start" : k === xTicks.length - 1 ? "end" : "middle"}>
                {dateOf(data[i].date)}
              </text>
            ))}
            {areaPath ? <path d={areaPath} fill="var(--primary)" opacity={0.12} /> : null}
            {data.map((d, i) =>
              d.dot != null ? <circle key={i} cx={x(i)} cy={y(d.dot)} r={2.5} fill="var(--text-muted)" /> : null,
            )}
            <path d={path} fill="none" stroke="var(--primary)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
            {!dotLabel
              ? data.map((d, i) => (d.line !== null && data.length <= 40 ? <circle key={`l${i}`} cx={x(i)} cy={y(d.line)} r={3} fill="var(--primary)" /> : null))
              : null}
            {a ? (
              <g>
                <line x1={x(active!)} x2={x(active!)} y1={top} y2={top + h} stroke="var(--text-muted)" strokeDasharray="3 3" />
                {a.line !== null ? <circle cx={x(active!)} cy={y(a.line)} r={4.5} fill="var(--primary)" stroke="var(--surface)" strokeWidth={2} /> : null}
              </g>
            ) : null}
          </svg>
        ) : null}
      </div>
    </div>
  );
}
