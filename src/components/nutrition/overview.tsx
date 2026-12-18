"use client";

import { CalendarDays, ChevronLeft, ChevronRight, ChevronRight as Arrow, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { IconTile } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { addDays, countDe, formatNumberDe } from "@/lib/dates";
import { summarizeActivities } from "@/lib/domain/nutrition/activity";
import { calorieBudget, mealTarget } from "@/lib/domain/nutrition/budget";
import type { NutritionDayData } from "@/lib/domain/nutrition/day-data";
import { mergeEntries, summarizeDay } from "@/lib/domain/nutrition/diary";
import { useNutritionDay } from "@/lib/nutrition/day-store";
import { useDiaryStore } from "@/lib/nutrition/store";
import { CalendarSheet } from "./calendar-sheet";
import { ActivityCard, NoteCard, WaterCard, WeightCard } from "./day-cards";
import { Bar, MEAL_ICONS, MacroStat, Ring } from "./parts";

const syncText = {
  idle: null,
  pending: "Wird gespeichert …",
  syncing: "Wird gespeichert …",
  offline: "Offline – auf dem Gerät gesichert",
  error: "Übertragung fehlgeschlagen – wird wiederholt",
  auth: "Bitte erneut anmelden, Einträge bleiben gesichert",
} as const;

const dayFmt = new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const dateFmt = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "short", timeZone: "UTC" });

export function dayLabel(date: string, today: string): string {
  const rel = date === today ? "Heute" : date === addDays(today, -1) ? "Gestern" : date === addDays(today, 1) ? "Morgen" : null;
  const d = new Date(`${date}T00:00:00Z`);
  return rel ? `${rel}, ${dateFmt.format(d)}` : dayFmt.format(d);
}

const dayHref = (date: string, today: string) => (date === today ? "/nutrition" : `/nutrition?date=${date}`);
export const mealHref = (date: string, slot: string, label?: string | null) => `/nutrition/meal?date=${date}&slot=${slot}${label ? `&label=${encodeURIComponent(label)}` : ""}`;
export const addHref = (date: string, slot: string, label?: string | null, method?: string) =>
  `/nutrition/add?date=${date}&slot=${slot}${label ? `&label=${encodeURIComponent(label)}` : ""}${method ? `&method=${method}` : ""}`;

/** Ernährungsübersicht eines Tags (Ernährung 2.0). */
export function NutritionOverview({ initial }: { initial: NutritionDayData }) {
  const { day } = useNutritionDay(initial.date, initial);
  const d = day ?? initial;
  const router = useRouter();
  const { pending, sync } = useDiaryStore();
  const [calendar, setCalendar] = useState(false);
  const entries = mergeEntries(d.entries, pending).filter((e) => e.date === d.date && !e.deletedAt);
  const sum = summarizeDay(entries);
  const t = sum.totals;
  const act = summarizeActivities(d.activities);
  const b = calorieBudget({ goal: d.target?.kcal, eaten: t.totals.kcal, burned: act.kcal, addBurned: d.settings.addBurnedKcal });
  const maxDate = addDays(d.today, 7);

  // Jedes Speichern leert den Seiten-Cache; die Erfassung je Mahlzeit danach erneut ganz vorladen,
  // damit Plus sofort öffnet, auch wenn das Netz gleich danach wegbricht.
  const addTargets = sum.meals.map((m) => addHref(d.date, m.slot, m.slot === "custom" ? m.label : null)).join(" ");
  useEffect(() => {
    if (sync !== "idle") return;
    for (const href of addTargets.split(" ")) router.prefetch(href, { kind: "full" });
  }, [sync, addTargets, router]);

  return (
    <div className="space-y-4">
      {/* Datum */}
      <nav className="flex items-center gap-1" aria-label="Tag wählen">
        <Link href={dayHref(addDays(d.date, -1), d.today)} aria-label="Vorheriger Tag" className="grid size-11 place-items-center rounded-full text-muted hover:bg-surface-2">
          <ChevronLeft className="size-5" />
        </Link>
        <button type="button" onClick={() => setCalendar(true)} className="flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl text-[15px] font-semibold hover:bg-surface-2" aria-label={`${dayLabel(d.date, d.today)}, Kalender öffnen`}>
          <CalendarDays className="size-4 text-muted" aria-hidden />
          <span className="truncate">{dayLabel(d.date, d.today)}</span>
        </button>
        {d.date !== d.today ? (
          <Link href="/nutrition" className="flex h-9 items-center rounded-full bg-primary-soft px-3 text-[13px] font-semibold text-primary">
            Heute
          </Link>
        ) : null}
        <Link
          href={dayHref(addDays(d.date, 1), d.today)}
          aria-label="Nächster Tag"
          aria-disabled={addDays(d.date, 1) > maxDate}
          className={cn("grid size-11 place-items-center rounded-full text-muted hover:bg-surface-2", addDays(d.date, 1) > maxDate && "pointer-events-none opacity-30")}
        >
          <ChevronRight className="size-5" />
        </Link>
      </nav>
      <CalendarSheet open={calendar} onClose={() => setCalendar(false)} value={d.date} today={d.today} maxDate={maxDate} onPick={(x) => router.push(dayHref(x, d.today))} />

      {/* Kalorien und Makros */}
      <section className="rounded-card bg-surface p-4" aria-label="Kalorien und Makros">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1 space-y-3">
            <Stat label="Gegessen" value={t.totals.kcal} />
            <Stat label="Verbrannt" value={act.kcal} hint={b.burnedAdded ? "im Budget" : act.kcal ? "separat" : undefined} />
          </div>
          <Ring ratio={b.ratio} over={b.over}>
            {b.remaining !== null ? (
              <div>
                <p className="text-[26px] font-bold leading-none tabular" data-testid="kcal-remaining">
                  {formatNumberDe(Math.abs(b.remaining))}
                </p>
                <p className="mt-1 text-[12px] text-muted">{b.over ? "kcal zu viel" : "verbleibend"}</p>
              </div>
            ) : (
              <div>
                <p className="text-[26px] font-bold leading-none tabular">{formatNumberDe(t.totals.kcal)}</p>
                <p className="mt-1 text-[12px] text-muted">kcal</p>
              </div>
            )}
          </Ring>
        </div>
        <p className="mt-2 text-[13px] text-muted tabular">
          {b.budget !== null ? (
            <Link href="/nutrition/goals" className="underline-offset-4 hover:underline">
              Ziel {formatNumberDe(b.goal!)} kcal{b.burnedAdded ? ` + ${formatNumberDe(b.burnedAdded)} verbrannt` : ""}
            </Link>
          ) : (
            <Link href="/nutrition/goals" className="font-medium text-primary">
              Kalorienziel festlegen
            </Link>
          )}
        </p>
        <div className="mt-4 grid grid-cols-3 gap-3">
          <MacroStat label="Kohlenhydrate" value={t.totals.carbsG} target={d.target?.carbsG} missing={t.missing.carbsG} />
          <MacroStat label="Eiweiß" value={t.totals.proteinG} target={d.target?.proteinG} missing={t.missing.proteinG} />
          <MacroStat label="Fett" value={t.totals.fatG} target={d.target?.fatG} missing={t.missing.fatG} />
        </div>
        {t.missing.kcal ? <p className="mt-3 text-[13px] text-warning">{countDe(t.missing.kcal, "Eintrag", "Einträge")} ohne Kalorienangabe nicht mitgezählt.</p> : null}
        <div className="mt-3 flex items-center justify-between border-t border-border pt-1">
          <p className="text-[12px] text-muted" role="status">
            {syncText[sync] ?? ""}
          </p>
          <Link href={`/nutrition/day?date=${d.date}`} className="-mr-1 flex min-h-11 items-center gap-0.5 px-1 text-sm font-medium text-primary">
            Details <Arrow className="size-4" aria-hidden />
          </Link>
        </div>
      </section>

      {/* Mahlzeiten */}
      <section aria-labelledby="meals-title">
        <h2 id="meals-title" className="mb-2 px-1 text-lg font-bold tracking-tight">
          Mahlzeiten
        </h2>
        <ul className="space-y-2">
          {sum.meals.map((m) => {
            const Icon = MEAL_ICONS[m.slot];
            const target = m.slot === "custom" ? null : mealTarget(m.slot, d.settings.mealKcalTargets, d.target);
            const kcal = m.totals.totals.kcal;
            const label = m.slot === "custom" ? m.label : null;
            const preview = m.entries.map((e) => e.name).join(", ");
            return (
              <li key={`${m.slot}-${m.label}`} className="rounded-card bg-surface" data-testid={`meal-${m.slot}`}>
                <div className="flex items-center gap-2 py-2.5 pl-3 pr-1.5">
                  <Link href={mealHref(d.date, m.slot, label)} className="flex min-w-0 flex-1 items-center gap-3 py-0.5" aria-label={`${m.label} öffnen`}>
                    <IconTile>
                      <Icon size={18} />
                    </IconTile>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-[16px] font-semibold">{m.label}</span>
                        <span className="shrink-0 text-[13px] text-muted tabular">
                          <span className="font-semibold text-text">{formatNumberDe(kcal)}</span>
                          {target ? ` / ${formatNumberDe(target.kcal)}` : ""} kcal
                        </span>
                      </span>
                      <span className="mt-0.5 block truncate text-[13px] text-muted">{preview || "Noch nichts eingetragen"}</span>
                      {target ? <Bar value={kcal} target={target.kcal} label={`${m.label} Kalorien`} className="mt-1.5" /> : null}
                    </span>
                  </Link>
                  <Link
                    href={addHref(d.date, m.slot, label)}
                    // Ganz vorladen (inkl. URL): Plus öffnet die Erfassung sofort, auch bei kurzem Netzausfall.
                    prefetch={true}
                    aria-label={`Zu ${m.label} hinzufügen`}
                    className="grid size-11 shrink-0 place-items-center rounded-full motion-safe:active:scale-90 motion-safe:transition-transform"
                  >
                    <span className="grid size-9 place-items-center rounded-full bg-primary text-on-primary">
                      <Plus className="size-5" strokeWidth={2.6} />
                    </span>
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
        <CustomMeal date={d.date} />
      </section>

      <WaterCard day={d} />
      <ActivityCard day={d} steps={act.steps} />
      <WeightCard day={d} />
      <NoteCard day={d} />
      <p className="px-1 text-center text-[12px] text-muted">
        <Link href="/nutrition/goals" className="underline-offset-4 hover:underline">
          Ziele und Einstellungen
        </Link>
        {" · "}
        <Link href="/nutrition/recipes" className="underline-offset-4 hover:underline">
          Rezepte und Mahlzeiten
        </Link>
      </p>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div>
      <p className="text-[12px] text-muted">{label}</p>
      <p className="text-[20px] font-semibold leading-tight tabular" data-testid={`kcal-${label === "Gegessen" ? "eaten" : "burned"}`}>
        {formatNumberDe(value)} <span className="text-[13px] font-normal text-muted">kcal</span>
      </p>
      {hint ? <p className="text-[11px] text-muted">{hint}</p> : null}
    </div>
  );
}

function CustomMeal({ date }: { date: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-2 flex h-11 w-full items-center justify-center gap-1.5 rounded-xl text-sm font-medium text-muted hover:bg-surface hover:text-text">
        <Plus className="size-4" /> Eigene Mahlzeit
      </button>
    );
  return (
    <form
      className="mt-2 flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const n = name.trim().slice(0, 60);
        if (n) router.push(addHref(date, "custom", n));
      }}
    >
      <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Nach dem Training" aria-label="Name der Mahlzeit" autoFocus maxLength={60} />
      <Button type="submit" disabled={!name.trim()}>
        Weiter
      </Button>
    </form>
  );
}

