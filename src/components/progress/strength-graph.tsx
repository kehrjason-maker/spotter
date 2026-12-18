"use client";

import { Trophy } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { niceTicks } from "@/lib/chart";
import { cn } from "@/lib/cn";
import { formatDateDe } from "@/lib/dates";
import {
  formatMetric,
  formatSet,
  metricValue,
  type SessionPoint,
  type StrengthKind,
  type StrengthMetric,
} from "@/lib/domain/progress/strength-analysis";

const DAY = 86_400_000;
const PR_LABEL = { e1rm: "1RM", weight: "Gewicht", reps: "Wdh." } as const;

/**
 * Großer Kraftgraph: Zeitachse nach Datum (Abstände entsprechen echten Tagen), neongrüne Linie mit
 * zarter Fläche. Antippen, Ziehen oder Pfeiltasten wählen eine Einheit; die Karte darüber zeigt Datum,
 * Wert, besten Satz (Gewicht × Wiederholungen) und das geschätzte 1RM.
 */
export function StrengthGraph({
  points,
  metric,
  kind,
  animationKey,
  label,
  height = 224,
}: {
  points: SessionPoint[];
  metric: StrengthMetric;
  kind: StrengthKind;
  /** Wechselt bei Übung/Zeitraum/Kennzahl: Linie zeichnet sich neu ein. */
  animationKey: string;
  label: string;
  height?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const gradient = useId();
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Neue Daten: Auswahl zurücksetzen (Zustand beim Rendern angleichen statt im Effekt).
  const [shownKey, setShownKey] = useState(animationKey);
  if (shownKey !== animationKey) {
    setShownKey(animationKey);
    setActive(null);
  }

  const values = points.map((p) => metricValue(p, metric) as number);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pad = (hi - lo) * 0.12 || Math.max(1, Math.abs(hi) * 0.05);
  const ticks = niceTicks(Math.max(0, lo - pad), hi + pad);
  const yMin = Math.min(Math.max(0, lo - pad), ticks[0] ?? lo);
  const yMax = Math.max(hi + pad, ticks.at(-1) ?? hi);
  const left = 38;
  const right = 12;
  const top = 12;
  const bottom = 22;
  const w = Math.max(0, width - left - right);
  const h = height - top - bottom;
  const times = points.map((p) => Date.parse(`${p.date}T00:00:00Z`));
  const t0 = times[0] ?? 0;
  const span = Math.max(DAY, (times.at(-1) ?? 0) - t0);
  const x = (i: number) => left + (points.length === 1 ? w / 2 : ((times[i] - t0) / span) * w);
  const y = (v: number) => top + h - ((v - yMin) / (yMax - yMin || 1)) * h;
  const path = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const area = points.length > 1 ? `${path}L${x(points.length - 1).toFixed(1)},${top + h}L${x(0).toFixed(1)},${top + h}Z` : "";
  const xLabels = xTicks(times, t0, span);

  function pick(clientX: number) {
    const r = box.current?.getBoundingClientRect();
    if (!r || !points.length) return;
    const px = clientX - r.left;
    let best = 0;
    for (let i = 1; i < points.length; i++) if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
    setActive(best);
  }
  function onKey(e: KeyboardEvent) {
    if (!points.length) return;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const d = e.key === "ArrowLeft" ? -1 : 1;
      setActive((a) => Math.max(0, Math.min(points.length - 1, (a ?? (d > 0 ? -1 : points.length)) + d)));
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      setActive(e.key === "Home" ? 0 : points.length - 1);
    } else if (e.key === "Escape") setActive(null);
  }

  const a = active !== null ? points[active] : null;
  const showDots = points.length <= 40;
  // Karte über dem Punkt, an den Rändern eingerückt.
  const cardW = 196;
  const cardLeft = a ? Math.max(0, Math.min(width - cardW, x(active!) - cardW / 2)) : 0;

  return (
    <div className="relative">
      <div
        ref={box}
        style={{ height }}
        className="w-full touch-pan-y select-none rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-focus"
        role="img"
        tabIndex={0}
        aria-label={`${label}: ${points.length} ${points.length === 1 ? "Einheit" : "Einheiten"}. Pfeiltasten wählen eine Einheit.`}
        onKeyDown={onKey}
        onPointerDown={(e) => pick(e.clientX)}
        onPointerMove={(e) => (e.pointerType === "mouse" || e.buttons ? pick(e.clientX) : undefined)}
        onPointerLeave={(e) => (e.pointerType === "mouse" ? setActive(null) : undefined)}
        onBlur={() => setActive(null)}
      >
        {width > 0 ? (
          <svg width={width} height={height} className="block overflow-visible" aria-hidden>
            <defs>
              <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.26} />
                <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
              </linearGradient>
            </defs>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={left} x2={width - right} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeWidth={1} strokeDasharray="2 4" />
                <text x={left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--text-muted)" className="tabular">
                  {tickLabel(t)}
                </text>
              </g>
            ))}
            {xLabels.map(({ t, label: text }, k) => {
              const px = left + (points.length === 1 ? w / 2 : ((t - t0) / span) * w);
              return (
                <text key={t} x={px} y={height - 4} fontSize={11} fill="var(--text-muted)" textAnchor={xLabels.length === 1 ? "middle" : k === 0 ? "start" : k === xLabels.length - 1 ? "end" : "middle"}>
                  {text}
                </text>
              );
            })}
            <g key={animationKey}>
              {area ? <path d={area} fill={`url(#${gradient})`} className="animate-fade-in" /> : null}
              {points.length > 1 ? (
                <path d={path} pathLength={1} fill="none" stroke="var(--primary)" strokeWidth={2.75} strokeLinejoin="round" strokeLinecap="round" className="animate-line-draw" />
              ) : null}
              <g className="animate-fade-in">
                {points.map((p, i) =>
                  p.prs.length ? (
                    <circle key={p.id} cx={x(i)} cy={y(values[i])} r={4.5} fill="var(--surface)" stroke="var(--primary)" strokeWidth={2.25} />
                  ) : p.deload ? (
                    <circle key={p.id} cx={x(i)} cy={y(values[i])} r={3.5} fill="var(--surface)" stroke="var(--text-muted)" strokeWidth={1.75} />
                  ) : showDots || points.length === 1 ? (
                    <circle key={p.id} cx={x(i)} cy={y(values[i])} r={points.length === 1 ? 5 : 2.75} fill="var(--primary)" />
                  ) : null,
                )}
              </g>
            </g>
            {a ? (
              <g>
                <line x1={x(active!)} x2={x(active!)} y1={top} y2={top + h} stroke="var(--text-muted)" strokeOpacity={0.6} strokeDasharray="3 3" />
                <circle cx={x(active!)} cy={y(values[active!])} r={9} fill="var(--primary)" opacity={0.18} />
                <circle cx={x(active!)} cy={y(values[active!])} r={5} fill="var(--primary)" stroke="var(--surface)" strokeWidth={2} />
              </g>
            ) : null}
          </svg>
        ) : null}
      </div>
      {a ? (
        <div
          className="pointer-events-none absolute -top-2 z-10 -translate-y-full rounded-xl border border-border bg-surface-2/95 px-3 py-2 shadow-lg backdrop-blur animate-toast"
          style={{ left: cardLeft, width: cardW }}
          aria-live="polite"
          data-testid="strength-tooltip"
        >
          <p className="text-[12px] text-muted">{formatDateDe(a.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</p>
          <p className="text-[18px] font-bold leading-tight tabular">{formatMetric(values[active!], metric, kind)}</p>
          <p className="text-[13px] tabular">
            {formatSet(a.best, kind)}
            {a.best.rir !== null ? <span className="text-muted"> · RIR {a.best.rir}</span> : null}
          </p>
          {metric !== "e1rm" && a.e1rm !== null ? <p className="text-[12px] text-muted tabular">1RM geschätzt {formatMetric(a.e1rm, "e1rm", kind)}</p> : null}
          {a.prs.length || a.deload ? (
            <p className={cn("mt-1 flex items-center gap-1 text-[12px] font-semibold", a.prs.length ? "text-primary" : "text-muted")}>
              {a.prs.length ? (
                <>
                  <Trophy size={13} aria-hidden /> Bestleistung {a.prs.map((k) => PR_LABEL[k]).join(" · ")}
                </>
              ) : (
                "Entlastungswoche"
              )}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

const tickFmt = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 });
const kFmt = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 });
function tickLabel(t: number) {
  return Math.abs(t) >= 10_000 ? `${kFmt.format(t / 1000)}k` : tickFmt.format(t);
}

/** Bis zu vier Datumsbeschriftungen gleichmäßig über die Zeitachse; Monat/Jahr bei langen Zeiträumen. */
function xTicks(times: number[], t0: number, span: number): { t: number; label: string }[] {
  if (!times.length) return [];
  if (times.length === 1) return [{ t: t0, label: fmt(t0, span) }];
  const n = times.length <= 3 ? times.length : 4;
  const out: { t: number; label: string }[] = [];
  for (let k = 0; k < n; k++) {
    const t = n === times.length ? times[k] : t0 + (span * k) / (n - 1);
    const label = fmt(t, span);
    if (!out.some((o) => o.label === label)) out.push({ t, label });
  }
  return out;
}

function fmt(t: number, span: number) {
  const d = new Date(t);
  const opts: Intl.DateTimeFormatOptions = span > 300 * DAY ? { month: "short", year: "2-digit" } : { day: "numeric", month: "short" };
  return new Intl.DateTimeFormat("de-DE", { ...opts, timeZone: "UTC" }).format(d);
}
