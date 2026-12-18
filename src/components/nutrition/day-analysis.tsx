"use client";

/**
 * Tagesanalyse (Ernährung 2.0): alle erfassten Nährwerte des Tags mit Ziel und Balken, umschaltbar
 * auf einzelne Mahlzeiten. Fehlende Werte zählen nie als 0, ohne Ziel gibt es keinen vollen Balken.
 */
import Link from "next/link";
import { useMemo, useState } from "react";
import { Notice } from "@/components/ui/notice";
import { cn } from "@/lib/cn";
import { countDe, formatNumberDe } from "@/lib/dates";
import { summarizeActivities } from "@/lib/domain/nutrition/activity";
import { calorieBudget, mealTarget } from "@/lib/domain/nutrition/budget";
import type { NutritionDayData } from "@/lib/domain/nutrition/day-data";
import { mergeEntries, summarizeDay } from "@/lib/domain/nutrition/diary";
import { waterTotal } from "@/lib/domain/nutrition/water";
import { useNutritionDay } from "@/lib/nutrition/day-store";
import { useDiaryStore } from "@/lib/nutrition/store";
import { dayLabel, mealHref } from "./overview";
import { Bar, FocusHeader, useBack } from "./parts";

type Row = { label: string; value: number; missing: number; target: number | null; unit: string; digits: number; testid: string };

export function DayAnalysis({ initial, date, today: todayProp }: { initial: NutritionDayData | null; date: string; today: string }) {
  const { day, error, reload } = useNutritionDay(date, initial);
  const { pending } = useDiaryStore();
  const today = day?.today ?? todayProp;
  const back = useBack(`/nutrition${date === today ? "" : `?date=${date}`}`);
  const [meal, setMeal] = useState<number>(-1);
  const sum = useMemo(() => (day ? summarizeDay(mergeEntries(day.entries, pending).filter((e) => e.date === date && !e.deletedAt)) : null), [day, pending, date]);
  const meals = sum?.meals.filter((m) => m.entries.length) ?? [];
  const current = meal >= 0 ? meals[meal] : null;
  const totals = current ? current.totals : sum?.totals;
  const dayTarget = day?.target ?? null;
  const t = current && day ? mealTarget(current.slot, day.settings.mealKcalTargets, dayTarget) : current ? null : dayTarget;
  const fiberTarget = !current ? (dayTarget?.fiberG ?? null) : null;

  const rows: Row[] = totals
    ? [
        { label: "Kalorien", value: totals.totals.kcal, missing: totals.missing.kcal, target: t?.kcal ?? null, unit: "kcal", digits: 0, testid: "kcal" },
        { label: "Kohlenhydrate", value: totals.totals.carbsG, missing: totals.missing.carbsG, target: t?.carbsG ?? null, unit: "g", digits: 1, testid: "carbs" },
        { label: "Eiweiß", value: totals.totals.proteinG, missing: totals.missing.proteinG, target: t?.proteinG ?? null, unit: "g", digits: 1, testid: "protein" },
        { label: "Fett", value: totals.totals.fatG, missing: totals.missing.fatG, target: t?.fatG ?? null, unit: "g", digits: 1, testid: "fat" },
        { label: "Ballaststoffe", value: totals.totals.fiberG, missing: totals.missing.fiberG, target: fiberTarget, unit: "g", digits: 1, testid: "fiber" },
      ]
    : [];

  const act = day ? summarizeActivities(day.activities) : null;
  const budget = day && sum ? calorieBudget({ goal: dayTarget?.kcal, eaten: sum.totals.totals.kcal, burned: act?.kcal ?? 0, addBurned: day.settings.addBurnedKcal }) : null;
  const water = day ? waterTotal(day.water) : 0;
  const waterGoal = day ? (day.settings.waterGoalMl ?? null) : null;
  const energy = totals ? macroEnergy(totals.totals) : null;

  return (
    <div className="pb-10">
      <FocusHeader title="Tagesanalyse" subtitle={dayLabel(date, today)} onBack={back} />
      {error && !day ? (
        <Notice tone="warning" className="mt-4">
          {error}{" "}
          <button type="button" className="font-semibold underline" onClick={reload}>
            Erneut versuchen
          </button>
        </Notice>
      ) : null}
      {!day && !error ? <div className="mt-4 h-60 animate-pulse rounded-card bg-surface" role="status" aria-label="Lädt" /> : null}
      {day && sum ? (
        <>
          {/* Mahlzeit wählen */}
          <div className="-mx-4 mt-3 overflow-x-auto px-4 [scrollbar-width:none]" role="tablist" aria-label="Bereich">
            <div className="flex w-max gap-2">
              {[{ label: "Ganzer Tag", i: -1 }, ...meals.map((m, i) => ({ label: m.label, i }))].map((o) => (
                <button
                  key={o.i}
                  type="button"
                  role="tab"
                  aria-selected={meal === o.i}
                  onClick={() => setMeal(o.i)}
                  className={cn("h-9 rounded-full px-3.5 text-[14px] font-medium", meal === o.i ? "bg-primary text-on-primary" : "bg-surface text-text")}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>

          {!sum.totals.entries ? (
            <p className="mt-6 rounded-card bg-surface p-5 text-center text-[14px] text-muted">An diesem Tag ist noch nichts eingetragen.</p>
          ) : null}

          <section className="mt-4 space-y-4 rounded-card bg-surface p-4" aria-label="Nährwerte">
            {rows.map((r) => (
              <div key={r.label} data-testid={`analysis-${r.testid}`}>
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-[15px] font-medium">{r.label}</p>
                  <p className="text-[15px] tabular">
                    <span className="font-semibold">{formatNumberDe(r.value, r.value % 1 ? r.digits : 0)}</span>
                    <span className="text-muted">{r.target ? ` / ${formatNumberDe(r.target)} ${r.unit}` : ` ${r.unit}`}</span>
                  </p>
                </div>
                <Bar value={r.value} target={r.target} label={r.label} className="mt-2" />
                <p className="mt-1 text-[12px] text-muted">
                  {r.target ? `${Math.round((r.value / r.target) * 100)} % vom Ziel` : current && r.unit === "kcal" ? "Kein Mahlzeitenziel festgelegt" : r.label === "Ballaststoffe" && !current ? "Kein Ziel hinterlegt" : current ? "" : "Kein Ziel festgelegt"}
                  {r.missing ? <span className="text-warning">{` · ${countDe(r.missing, "Eintrag", "Einträge")} ohne Angabe (nicht als 0 gezählt)`}</span> : null}
                </p>
              </div>
            ))}
          </section>

          {energy ? (
            <section className="mt-4 rounded-card bg-surface p-4" aria-label="Energieverteilung">
              <p className="text-[15px] font-medium">Energie aus Makros</p>
              <div className="mt-2 flex h-2.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                <div className="bg-primary" style={{ width: `${energy.carbs}%` }} />
                <div className="bg-[#7dd3fc]" style={{ width: `${energy.protein}%` }} />
                <div className="bg-[#fbbf24]" style={{ width: `${energy.fat}%` }} />
              </div>
              <p className="mt-2 text-[13px] text-muted tabular">
                <span className="text-primary">●</span> Kohlenhydrate {energy.carbs} % · <span className="text-[#7dd3fc]">●</span> Eiweiß {energy.protein} % · <span className="text-[#fbbf24]">●</span> Fett {energy.fat} %
              </p>
              <p className="mt-1 text-[12px] text-muted">Berechnet mit 4/4/9 kcal je g (Atwater), nur aus Einträgen mit Makroangaben.</p>
            </section>
          ) : null}

          {!current ? (
            <section className="mt-4 grid grid-cols-2 gap-2" aria-label="Weitere Werte">
              <Tile label="Verbrannt (Aktivitäten)" value={`${formatNumberDe(act?.kcal ?? 0)} kcal`} hint={day.settings.addBurnedKcal ? "wird zum Budget addiert" : "nicht im Budget"} />
              <Tile label="Bilanz" value={budget?.remaining !== null && budget?.remaining !== undefined ? `${budget.over ? "+" : ""}${formatNumberDe(Math.abs(budget.remaining))} kcal` : "kein Ziel"} hint={budget?.remaining !== null && budget?.remaining !== undefined ? (budget.over ? "über dem Ziel" : "verbleibend") : undefined} />
              <Tile label="Wasser" value={`${formatNumberDe(water / 1000, 2)} l`} hint={waterGoal ? `Ziel ${formatNumberDe(waterGoal / 1000, 1)} l` : "kein Ziel"} />
              <Tile label="Schritte" value={act?.steps ? formatNumberDe(act.steps) : "–"} hint={day.settings.stepGoal ? `Ziel ${formatNumberDe(day.settings.stepGoal)}` : "manuell erfasst"} />
            </section>
          ) : (
            <Link href={mealHref(date, current.slot, current.slot === "custom" ? current.label : null)} className="mt-4 block rounded-card bg-surface p-4 text-[15px] font-medium text-primary">
              {current.label} öffnen ({current.entries.length} Lebensmittel)
            </Link>
          )}
          <p className="mt-4 text-[12px] leading-relaxed text-muted">
            Zucker, gesättigte Fettsäuren und Salz zeigt Spotter je Lebensmittel im Detail. Im Tagebuch werden je Eintrag Kalorien, Makros und Ballaststoffe gespeichert, deshalb summiert die Analyse genau diese Werte.
          </p>
        </>
      ) : null}
    </div>
  );
}

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-card bg-surface p-3">
      <p className="text-[12px] text-muted">{label}</p>
      <p className="text-[17px] font-semibold tabular">{value}</p>
      {hint ? <p className="text-[11px] text-muted">{hint}</p> : null}
    </div>
  );
}

/** Anteil der Makros an der Energie (Atwater 4/4/9). null ohne Makros. */
function macroEnergy(t: { carbsG: number; proteinG: number; fatG: number }): { carbs: number; protein: number; fat: number } | null {
  const c = t.carbsG * 4;
  const p = t.proteinG * 4;
  const f = t.fatG * 9;
  const sum = c + p + f;
  if (sum <= 0) return null;
  const carbs = Math.round((c / sum) * 100);
  const protein = Math.round((p / sum) * 100);
  return { carbs, protein, fat: 100 - carbs - protein };
}
