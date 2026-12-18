"use client";

import { ChevronDown, ChevronRight, Dumbbell, Pin, Search, Trophy, X } from "lucide-react";
import Link from "next/link";
import { useDeferredValue, useEffect, useId, useMemo, useOptimistic, useRef, useState, useTransition, type ReactNode } from "react";
import { StrengthGraph } from "@/components/progress/strength-graph";
import { ButtonLink } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import { formatDateDe } from "@/lib/dates";
import {
  chartPoints,
  changeTone,
  FILTER_GROUPS,
  formatDelta,
  formatMetric,
  formatPct,
  formatSet,
  metricLabel,
  metricsFor,
  METRIC_INFO,
  overviewRow,
  pickerList,
  sessionPoints,
  STRENGTH_RANGES,
  strengthStats,
  strengthTrend,
  TREND_TEXT,
  type FilterGroup,
  type OverviewRow,
  type SessionPoint,
  type StrengthExercise,
  type StrengthMetric,
  type StrengthRange,
  type Tone,
} from "@/lib/domain/progress/strength-analysis";
import { setExercisePinned } from "@/server/workout-actions";

const VIEW_KEY = "spotter:strength-view";
const PARAM = "uebung";
const HISTORY_STEP = 5;
const OVERVIEW_STEP = 8;

const TONE_TEXT: Record<Tone, string> = { up: "text-primary", neutral: "text-muted", down: "text-danger" };
const TONE_CHIP: Record<Tone, string> = { up: "bg-primary-soft text-primary", neutral: "bg-surface-2 text-muted", down: "bg-danger-soft text-danger" };
/** Kurzer nächster Schritt zur Bewertung (ausführlich steht er in der Progressionsempfehlung im Training). */
const TREND_TIP: Partial<Record<keyof typeof TREND_TEXT, string>> = {
  stagnation: "Tipp: Pausen, Schlaf und gleichbleibende Ausführung prüfen. Hilft das nicht, Wiederholungsbereich oder Variante wechseln.",
  declining: "Häufige Ursachen: Ermüdung, wenig Schlaf oder ein Kaloriendefizit. Eine leichtere Woche kann helfen.",
};
const PR_LABEL = { e1rm: "1RM", weight: "Gewicht", reps: "Wdh." } as const;

const short = (d: string) => formatDateDe(d, { day: "numeric", month: "short" });
const shortYear = (d: string, today: string) => formatDateDe(d, d.slice(0, 4) === today.slice(0, 4) ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" });

const shortLabel = (m: StrengthMetric, kind: StrengthExercise["kind"]) => (m === "volume" && kind !== "load" ? "Wdh. gesamt" : METRIC_INFO[m].short);

const metricUnitIsKg = (m: StrengthMetric, kind: StrengthExercise["kind"]) => m === "e1rm" || (m === "weight" && kind === "load");

type Prepared = StrengthExercise & { points: SessionPoint[]; lastDate: string };

/**
 * Fortschritt → Kraft: Kraftanalyse je Übung. Alle Berechnungen laufen im Browser auf den einmal
 * geladenen Einheiten (eine Datenbankabfrage), daher wechseln Übung, Zeitraum und Kennzahl ohne Ladezeit.
 */
export function StrengthDashboard({ exercises, thumbs, today }: { exercises: StrengthExercise[]; thumbs: Record<string, ReactNode>; today: string }) {
  const prepared = useMemo<Prepared[]>(
    () =>
      exercises
        .map((e) => {
          const points = sessionPoints(e.sessions, e.kind);
          return { ...e, points, lastDate: points.at(-1)?.date ?? "" };
        })
        .filter((e) => e.points.length > 0),
    [exercises],
  );
  const serverPins = useMemo(() => new Set(exercises.filter((e) => e.pinned).map((e) => e.id)), [exercises]);
  const [pins, setPin] = useOptimistic(serverPins, (cur, [id, on]: [string, boolean]) => {
    const next = new Set(cur);
    if (on) next.add(id);
    else next.delete(id);
    return next;
  });
  const [, startTransition] = useTransition();
  const [pinError, setPinError] = useState<string | null>(null);
  const togglePin = (id: string) => {
    const on = !pins.has(id);
    setPinError(null);
    startTransition(async () => {
      setPin([id, on]);
      const res = await setExercisePinned({ exerciseId: id, pinned: on });
      if (!res.ok) setPinError(res.message ?? "Speichern fehlgeschlagen.");
    });
  };

  const list = useMemo(() => prepared.map((e) => ({ ...e, pinned: pins.has(e.id) })), [prepared, pins]);
  const ordered = useMemo(() => pickerList(list, "", null), [list]);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [range, setRange] = useState<StrengthRange>("3m");
  // Gewählte Kennzahl gilt für Übungen derselben Erfassungsart (z. B. Volumen in kg nicht auf Körpergewicht übertragen).
  const [metricChoice, setMetricChoice] = useState<{ metric: StrengthMetric; kind: StrengthExercise["kind"] } | null>(null);
  const [picker, setPicker] = useState(false);
  const top = useRef<HTMLDivElement>(null);

  // Gewählte Übung aus der URL, Zeitraum aus dem Gerät (im Effekt: Seite bleibt beim Tabwechsel erhalten).
  useEffect(() => {
    const restore = () => {
      const id = new URL(window.location.href).searchParams.get(PARAM);
      if (id) setSelectedId(id);
      try {
        const saved = JSON.parse(localStorage.getItem(VIEW_KEY) ?? "null") as { range?: string } | null;
        if (saved?.range && STRENGTH_RANGES.some((r) => r.value === saved.range)) setRange(saved.range as StrengthRange);
      } catch {
        /* ungültiger Eintrag: Standard */
      }
    };
    restore();
  }, []);

  if (!ordered.length) return <EmptyState />;

  // Standard: angepinnte zuerst, sonst die am häufigsten in den letzten 3 Monaten trainierte Übung.
  const fallback = ordered.find((e) => e.pinned) ?? [...ordered].sort((a, b) => recentCount(b, today) - recentCount(a, today) || b.lastDate.localeCompare(a.lastDate))[0];
  const current = ordered.find((e) => e.id === selectedId) ?? fallback;
  const metrics = metricsFor(current.kind, current.points);
  const metric = metricChoice && metricChoice.kind === current.kind && metrics.includes(metricChoice.metric) ? metricChoice.metric : metrics[0];

  const select = (id: string, scroll = false) => {
    setSelectedId(id);
    const url = new URL(window.location.href);
    url.searchParams.set(PARAM, id);
    window.history.replaceState(window.history.state, "", url);
    if (scroll) top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const chooseRange = (r: StrengthRange) => {
    setRange(r);
    try {
      localStorage.setItem(VIEW_KEY, JSON.stringify({ range: r }));
    } catch {
      /* privater Modus */
    }
  };

  return (
    <div className="space-y-5">
      <div ref={top} className="scroll-mt-4">
        <ExerciseAnalysis
          key={current.id}
          ex={current}
          thumb={thumbs[current.id]}
          pinned={pins.has(current.id)}
          onTogglePin={() => togglePin(current.id)}
          onPick={() => setPicker(true)}
          metric={metric}
          metrics={metrics}
          onMetric={(m) => setMetricChoice({ metric: m, kind: current.kind })}
          range={range}
          onRange={chooseRange}
          today={today}
          pickable={ordered.length > 1}
        />
        {pinError ? (
          <p role="alert" className="mt-2 text-[13px] text-danger">
            {pinError}
          </p>
        ) : null}
      </div>
      {ordered.length > 1 ? (
        <Overview items={ordered} thumbs={thumbs} range={range} today={today} selectedId={current.id} onSelect={(id) => select(id, true)} />
      ) : null}
      <Picker
        open={picker}
        onClose={() => setPicker(false)}
        items={list}
        thumbs={thumbs}
        selectedId={current.id}
        onSelect={(id) => {
          select(id);
          setPicker(false);
        }}
        onTogglePin={togglePin}
      />
    </div>
  );
}

function recentCount(e: Prepared, today: string) {
  const from = chartPoints(e.points, "reps", "3m", today);
  return from.length;
}

function EmptyState() {
  return (
    <section className="rounded-card bg-surface p-5 text-center">
      <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-primary-soft text-primary" aria-hidden>
        <Dumbbell size={22} />
      </span>
      <h2 className="mt-3 text-[17px] font-semibold">Noch keine Kraftdaten</h2>
      <p className="mx-auto mt-1 max-w-xs text-[14px] text-muted">Schließe ein Training mit Gewicht und Wiederholungen ab. Danach siehst du hier deine Kraftentwicklung je Übung.</p>
      <ButtonLink href="/training" className="mt-4">
        Zum Training
      </ButtonLink>
    </section>
  );
}

// ───────────────────────── Analyse einer Übung ─────────────────────────

function ExerciseAnalysis({
  ex,
  thumb,
  pinned,
  onTogglePin,
  onPick,
  metric,
  metrics,
  onMetric,
  range,
  onRange,
  today,
  pickable,
}: {
  ex: Prepared;
  thumb: ReactNode;
  pinned: boolean;
  onTogglePin: () => void;
  onPick: () => void;
  metric: StrengthMetric;
  metrics: StrengthMetric[];
  onMetric: (m: StrengthMetric) => void;
  range: StrengthRange;
  onRange: (r: StrengthRange) => void;
  today: string;
  pickable: boolean;
}) {
  const points = useMemo(() => chartPoints(ex.points, metric, range, today), [ex.points, metric, range, today]);
  const stats = useMemo(() => strengthStats(ex.points, metric, range, today), [ex.points, metric, range, today]);
  const trend = useMemo(() => strengthTrend(ex.points, ex.kind), [ex.points, ex.kind]);
  const tone = changeTone(stats.change?.pct ?? null, trend.state);
  const prevTone = changeTone(stats.previous?.pct ?? null, trend.state);
  const rangeInfo = STRENGTH_RANGES.find((r) => r.value === range)!;
  const lastKnown = ex.points.filter((p) => p[metric] !== null).at(-1) ?? null;
  const label = metricLabel(metric, ex.kind);
  const fmt = (v: number) => formatMetric(v, metric, ex.kind);
  const titleId = useId();

  return (
    <section aria-labelledby={titleId} className="rounded-card bg-surface p-4">
      {/* Übung: Bild, Name (öffnet die Auswahl), Anpinnen */}
      <div className="flex items-center gap-3">
        {thumb}
        <button
          type="button"
          onClick={onPick}
          disabled={!pickable}
          className="group flex min-h-11 min-w-0 flex-1 items-center gap-1.5 text-left disabled:cursor-default"
          aria-haspopup="dialog"
          aria-label={pickable ? `Übung wechseln, gewählt: ${ex.name}` : undefined}
        >
          <span className="min-w-0">
            <span id={titleId} className="line-clamp-2 block text-[17px] font-semibold leading-tight">
              {ex.name}
            </span>
            <span className="block text-[12px] text-muted">
              {ex.points.length} {ex.points.length === 1 ? "Einheit" : "Einheiten"} · zuletzt {shortYear(ex.lastDate, today)}
            </span>
          </span>
          {pickable ? <ChevronDown size={18} className="shrink-0 text-muted transition-colors group-hover:text-text" aria-hidden /> : null}
        </button>
        <button
          type="button"
          onClick={onTogglePin}
          aria-pressed={pinned}
          aria-label={pinned ? `${ex.name} lösen` : `${ex.name} anpinnen`}
          className={cn("grid size-11 shrink-0 place-items-center rounded-xl transition-colors", pinned ? "bg-primary-soft text-primary" : "text-muted hover:bg-surface-2 hover:text-text")}
        >
          <Pin size={18} className={cn(pinned && "fill-current")} aria-hidden />
        </button>
      </div>

      {/* Aktuelle Leistung und Veränderung im Zeitraum */}
      <div className="mt-4">
        <p className="text-[13px] font-medium text-muted">{label}</p>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <p className="text-[34px] font-bold leading-none tracking-tight tabular" data-testid="strength-current">
            {stats.current ? fmt(stats.current.value) : lastKnown ? fmt(lastKnown[metric]!) : "–"}
          </p>
          {stats.change ? (
            <span className={cn("rounded-lg px-2 py-0.5 text-[13px] font-semibold tabular", TONE_CHIP[tone])} data-testid="strength-change">
              {formatDelta(stats.change.abs, metric, ex.kind)}
              {stats.change.pct !== null ? ` · ${formatPct(stats.change.pct)}` : ""}
            </span>
          ) : null}
        </div>
        <p className="mt-1 text-[12px] text-muted">
          {stats.change
            ? `seit ${shortYear(stats.change.from, today)} · ${stats.change.sessions} Einheiten`
            : stats.current
              ? `Veränderung ab 3 Einheiten im Zeitraum (bisher ${stats.sessions})`
              : lastKnown
                ? `zuletzt am ${shortYear(lastKnown.date, today)}, nicht im gewählten Zeitraum`
                : "Für diese Kennzahl gibt es noch keine Werte."}
        </p>
      </div>

      {/* Graph */}
      <div className="mt-4">
        {points.length ? (
          <StrengthGraph points={points} metric={metric} kind={ex.kind} label={`${ex.name} · ${label} · ${rangeInfo.long}`} animationKey={`${ex.id}|${metric}|${range}`} />
        ) : (
          <div className="grid h-[224px] place-items-center rounded-xl border border-dashed border-border px-6 text-center">
            <div>
              <p className="text-[14px] text-muted">Im Zeitraum „{rangeInfo.long}“ nicht trainiert.</p>
              {range !== "all" ? (
                <button type="button" onClick={() => onRange("all")} className="mt-2 min-h-11 text-[14px] font-semibold text-primary">
                  Gesamten Verlauf zeigen
                </button>
              ) : null}
            </div>
          </div>
        )}
        {points.length === 1 ? <p className="mt-1 text-[12px] text-muted">Ab der zweiten Einheit siehst du eine Linie.</p> : null}
      </div>

      {/* Zeitraum und Kennzahl */}
      <div role="radiogroup" aria-label="Zeitraum" className="mt-3 grid grid-cols-5 gap-1 rounded-xl bg-surface-2 p-1">
        {STRENGTH_RANGES.map((r) => (
          <button
            key={r.value}
            type="button"
            role="radio"
            aria-checked={range === r.value}
            aria-label={r.long}
            onClick={() => onRange(r.value)}
            className={cn("h-9 rounded-lg text-[13px] font-semibold transition-colors", range === r.value ? "bg-surface text-text shadow-sm" : "text-muted hover:text-text")}
          >
            {r.label}
          </button>
        ))}
      </div>
      {metrics.length > 1 ? (
        <div role="radiogroup" aria-label="Kennzahl" className="mt-2 flex gap-1.5">
          {metrics.map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={metric === m}
              aria-label={metricLabel(m, ex.kind)}
              onClick={() => onMetric(m)}
              className={cn(
                "h-9 min-w-0 flex-1 rounded-full border px-2 text-[13px] font-semibold transition-colors",
                metric === m ? "border-primary bg-primary-soft text-primary" : "border-border text-muted hover:text-text",
              )}
            >
              {shortLabel(m, ex.kind)}
            </button>
          ))}
        </div>
      ) : null}

      {/* Kennzahlen: Rekord, Vorzeitraum, Verlauf */}
      <dl className="mt-4 grid grid-cols-2 gap-2">
        <Stat label="Rekord" testId="strength-record">
          {stats.record ? (
            <>
              <dd className="text-[19px] font-bold leading-tight tabular">{fmt(stats.record.value)}</dd>
              <dd className="text-[12px] text-muted">{shortYear(stats.record.date, today)}</dd>
            </>
          ) : (
            <dd className="text-[19px] font-bold leading-tight text-muted">–</dd>
          )}
        </Stat>
        <Stat label="Vs. Vorzeitraum" testId="strength-previous">
          {stats.previous ? (
            <>
              <dd className={cn("text-[19px] font-bold leading-tight tabular", TONE_TEXT[prevTone])}>
                {stats.previous.pct !== null ? formatPct(stats.previous.pct) : formatDelta(stats.previous.abs, metric, ex.kind)}
              </dd>
              <dd className="text-[12px] text-muted tabular">
                Bestwert {fmt(stats.previous.before)} → {fmt(stats.previous.current)}
              </dd>
            </>
          ) : (
            <>
              <dd className="text-[19px] font-bold leading-tight text-muted">–</dd>
              <dd className="text-[12px] text-muted">{range === "all" ? "Bei „Gesamt“ kein Vorzeitraum" : "Je Zeitraum ab 2 Einheiten"}</dd>
            </>
          )}
        </Stat>
      </dl>
      <TrendNote state={trend.state} explanation={trend.explanation} />

      <History ex={ex} today={today} />
    </section>
  );
}

function Stat({ label, children, testId }: { label: string; children: ReactNode; testId: string }) {
  return (
    <div className="rounded-xl bg-surface-2 px-3 py-2.5" data-testid={testId}>
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</dt>
      {children}
    </div>
  );
}

function TrendNote({ state, explanation }: { state: keyof typeof TREND_TEXT; explanation: string }) {
  const t = TREND_TEXT[state];
  const advice = TREND_TIP[state];
  return (
    <div className="mt-2 rounded-xl bg-surface-2 px-3 py-2.5" data-testid="strength-trend">
      <p className="flex items-center gap-2 text-[14px] font-semibold">
        <span className={cn("size-2 shrink-0 rounded-full", t.tone === "up" ? "bg-primary" : t.tone === "down" ? "bg-danger" : "bg-muted")} aria-hidden />
        <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">Entwicklung</span>
        <span className={TONE_TEXT[t.tone] === "text-muted" ? "text-text" : TONE_TEXT[t.tone]}>{t.title}</span>
      </p>
      <p className="mt-0.5 text-[13px] text-muted">{explanation}</p>
      {advice ? <p className="mt-1 text-[13px] text-muted">{advice}</p> : null}
    </div>
  );
}

// ───────────────────────── Trainingshistorie ─────────────────────────

function History({ ex, today }: { ex: Prepared; today: string }) {
  const [shown, setShown] = useState(HISTORY_STEP);
  const sessions = useMemo(() => [...ex.points].reverse(), [ex.points]);
  return (
    <div className="mt-5">
      <h3 className="mb-2 text-[15px] font-semibold">Trainingshistorie</h3>
      <ol className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-bg" data-testid="strength-history">
        {sessions.slice(0, shown).map((p) => (
          <li key={p.id}>
            <Link href={`/training/history/${p.id}`} className="flex items-start gap-3 px-3 py-3 hover:bg-surface-2/60">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] font-semibold">
                  {formatDateDe(p.date, { weekday: "short", day: "numeric", month: "short", ...(p.date.slice(0, 4) !== today.slice(0, 4) ? { year: "numeric" } : {}) })}
                  {p.prs.length ? (
                    <span className="inline-flex items-center gap-1 rounded-md bg-primary-soft px-1.5 py-0.5 text-[11px] font-bold text-primary">
                      <Trophy size={11} aria-hidden /> Rekord {p.prs.map((k) => PR_LABEL[k]).join(" · ")}
                    </span>
                  ) : null}
                  {p.deload ? <span className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[11px] font-semibold text-muted">Entlastung</span> : null}
                  {p.aborted ? <span className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[11px] font-semibold text-muted">Abgebrochen</span> : null}
                </p>
                <p className="mt-1 flex flex-wrap gap-1.5 text-[13px] tabular" aria-label={`${p.sets.length} Sätze`}>
                  {p.sets.map((s, i) => {
                    const best = s === p.sets.find((x) => x.weightKg === p.best.weightKg && x.reps === p.best.reps && x.rir === p.best.rir);
                    return (
                      <span key={i} className={cn("rounded-md px-1.5 py-0.5", best ? "bg-primary-soft text-primary" : "bg-surface-2 text-text")}>
                        {formatSet(s, ex.kind)}
                        {s.rir !== null ? <span className="opacity-70"> @{s.rir}</span> : null}
                      </span>
                    );
                  })}
                </p>
                <p className="mt-1 text-[12px] text-muted tabular">
                  Bester Satz {formatSet(p.best, ex.kind)}
                  {p.e1rm !== null ? ` · 1RM geschätzt ${formatMetric(p.e1rm, "e1rm", ex.kind)}` : ""}
                </p>
              </div>
              <ChevronRight size={16} className="mt-1 shrink-0 text-muted" aria-hidden />
            </Link>
          </li>
        ))}
      </ol>
      {sessions.some((p) => p.sets.some((s) => s.rir !== null)) ? <p className="mt-1.5 text-[12px] text-muted">@ = Wiederholungen in Reserve (RIR). Grün: bester Satz der Einheit.</p> : null}
      {sessions.length > shown ? (
        <button type="button" onClick={() => setShown((n) => n + HISTORY_STEP * 2)} className="mt-1 min-h-11 w-full text-[14px] font-semibold text-primary">
          Ältere Einheiten zeigen ({sessions.length - shown})
        </button>
      ) : null}
    </div>
  );
}

// ───────────────────────── Übersicht aller Übungen ─────────────────────────

function Overview({
  items,
  thumbs,
  range,
  today,
  selectedId,
  onSelect,
}: {
  items: (Prepared & { pinned: boolean })[];
  thumbs: Record<string, ReactNode>;
  range: StrengthRange;
  today: string;
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const [shown, setShown] = useState(OVERVIEW_STEP);
  const rows = useMemo(
    () => items.map((e) => ({ ex: e, row: overviewRow(e, e.points, range, today) })).filter((x): x is { ex: Prepared & { pinned: boolean }; row: OverviewRow } => x.row !== null),
    [items, range, today],
  );
  const rangeLong = STRENGTH_RANGES.find((r) => r.value === range)!.long;
  return (
    <section aria-labelledby="strength-overview">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 id="strength-overview" className="text-lg font-bold tracking-tight">
          Alle Übungen
        </h2>
        <p className="text-[12px] text-muted">Veränderung · {rangeLong}</p>
      </div>
      <ul className="divide-y divide-border overflow-hidden rounded-card bg-surface" data-testid="strength-overview">
        {rows.slice(0, shown).map(({ ex, row }) => (
          <li key={ex.id}>
            <button
              type="button"
              onClick={() => onSelect(ex.id)}
              aria-current={ex.id === selectedId ? "true" : undefined}
              className={cn("flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-surface-2/60", ex.id === selectedId && "bg-surface-2/70")}
            >
              {thumbs[ex.id]}
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className="truncate text-[15px] font-semibold">{ex.name}</span>
                  {row.pr ? <Trophy size={14} className="shrink-0 text-primary" aria-label="Neue Bestleistung" /> : null}
                  {ex.pinned ? <Pin size={12} className="shrink-0 fill-current text-muted" aria-label="Angepinnt" /> : null}
                </span>
                <span className="block text-[13px] text-muted tabular">
                  {row.current ? formatMetric(row.current.value, row.metric, ex.kind) : "–"}
                  {metricUnitIsKg(row.metric, ex.kind) ? <span className="text-[12px]"> · {shortLabel(row.metric, ex.kind)}</span> : null}
                </span>
              </span>
              <Sparkline values={row.spark} tone={row.tone} />
              <span className={cn("w-16 shrink-0 text-right text-[14px] font-semibold tabular", TONE_TEXT[row.tone])}>{row.changePct !== null ? formatPct(row.changePct) : "–"}</span>
            </button>
          </li>
        ))}
      </ul>
      {rows.length > shown ? (
        <button type="button" onClick={() => setShown(rows.length)} className="mt-1 min-h-11 w-full text-[14px] font-semibold text-primary">
          Alle {rows.length} Übungen zeigen
        </button>
      ) : null}
      <p className="mt-1.5 text-[12px] text-muted">Veränderung ab 3 Einheiten im Zeitraum, sonst „–“. Jede Übung wird nur mit sich selbst verglichen.</p>
    </section>
  );
}

function Sparkline({ values, tone }: { values: number[]; tone: Tone }) {
  const W = 56;
  const H = 24;
  if (values.length < 2) return <span className="w-14 shrink-0" aria-hidden />;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const y = (v: number) => (hi === lo ? H / 2 : H - 2 - ((v - lo) / (hi - lo)) * (H - 4));
  const d = values.map((v, i) => `${i ? "L" : "M"}${((i / (values.length - 1)) * (W - 2) + 1).toFixed(1)},${y(v).toFixed(1)}`).join("");
  return (
    <svg width={W} height={H} className="shrink-0" aria-hidden>
      <path d={d} fill="none" stroke={tone === "up" ? "var(--primary)" : tone === "down" ? "var(--danger)" : "var(--text-muted)"} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// ───────────────────────── Übungsauswahl ─────────────────────────

function Picker({
  open,
  onClose,
  items,
  thumbs,
  selectedId,
  onSelect,
  onTogglePin,
}: {
  open: boolean;
  onClose: () => void;
  items: (Prepared & { pinned: boolean })[];
  thumbs: Record<string, ReactNode>;
  selectedId: string;
  onSelect: (id: string) => void;
  onTogglePin: (id: string) => void;
}) {
  const [q, setQ] = useState("");
  const [group, setGroup] = useState<FilterGroup | null>(null);
  const dq = useDeferredValue(q);
  const groups = useMemo(() => FILTER_GROUPS.filter((g) => items.some((e) => e.groups.includes(g.value))), [items]);
  const list = useMemo(() => pickerList(items, dq, group), [items, dq, group]);
  return (
    <Sheet open={open} onClose={onClose} title="Übung wählen">
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Übung suchen"
            aria-label="Übung suchen"
            className="h-11 w-full rounded-xl border border-border bg-bg pl-9 pr-10 text-base outline-none focus:border-primary"
          />
          {q ? (
            <button type="button" onClick={() => setQ("")} aria-label="Suche leeren" className="absolute right-1 top-1/2 grid size-9 -translate-y-1/2 place-items-center text-muted">
              <X size={16} aria-hidden />
            </button>
          ) : null}
        </div>
        {groups.length > 1 ? (
          <div role="radiogroup" aria-label="Muskelgruppe" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none]">
            {[{ value: null, label: "Alle" }, ...groups].map((g) => (
              <button
                key={g.label}
                type="button"
                role="radio"
                aria-checked={group === g.value}
                onClick={() => setGroup(g.value as FilterGroup | null)}
                className={cn(
                  "h-9 shrink-0 rounded-full border px-3.5 text-[13px] font-semibold transition-colors",
                  group === g.value ? "border-primary bg-primary-soft text-primary" : "border-border text-muted hover:text-text",
                )}
              >
                {g.label}
              </button>
            ))}
          </div>
        ) : null}
        {list.length ? (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-bg" aria-label="Trainierte Übungen">
            {list.map((e) => (
              <li key={e.id} className="flex items-center">
                <button
                  type="button"
                  onClick={() => onSelect(e.id)}
                  aria-current={e.id === selectedId ? "true" : undefined}
                  className={cn("flex min-w-0 flex-1 items-center gap-3 py-2 pl-3 text-left hover:bg-surface-2/60", e.id === selectedId && "bg-surface-2/70")}
                >
                  {thumbs[e.id]}
                  <span className="min-w-0">
                    <span className={cn("block truncate text-[15px] font-semibold", e.id === selectedId && "text-primary")}>{e.name}</span>
                    <span className="block text-[12px] text-muted">
                      {e.points.length} {e.points.length === 1 ? "Einheit" : "Einheiten"} · zuletzt {short(e.lastDate)}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onTogglePin(e.id)}
                  aria-pressed={e.pinned}
                  aria-label={e.pinned ? `${e.name} lösen` : `${e.name} anpinnen`}
                  className={cn("grid size-12 shrink-0 place-items-center", e.pinned ? "text-primary" : "text-muted hover:text-text")}
                >
                  <Pin size={17} className={cn(e.pinned && "fill-current")} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-6 text-center text-[14px] text-muted">Keine trainierte Übung gefunden.</p>
        )}
        <p className="text-[12px] text-muted">Hier erscheinen Übungen, für die du schon Sätze erfasst hast. Angepinnte stehen oben.</p>
      </div>
    </Sheet>
  );
}
