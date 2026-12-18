"use client";

import { Check, ChevronLeft, ChevronRight, CircleDashed, X } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { formatDateDe, WEEKDAY_LONG_DE, WEEKDAY_SHORT_DE } from "@/lib/dates";
import { isoWeek, type CalendarItem, type CalendarWeek } from "@/lib/domain/training/calendar";
import { openDay } from "./day-detail";

const MARK_TEXT = { completed: "trainiert", partial: "teilweise trainiert", overdue: "nicht trainiert", planned: "Training geplant", skipped: "übersprungen" } as const;
const ITEM_TEXT: Record<CalendarItem["status"], string> = {
  completed: "Vollständig",
  partial: "Teilweise",
  aborted: "Abgebrochen",
  active: "Läuft",
  overdue: "Verpasst",
  planned: "Geplant",
  moved: "Verschoben",
  skipped: "Übersprungen",
};
/** Gleicher Wortlaut wie die Hauptaktion („… nachholen“). */
const itemText = (item: CalendarItem) => (item.status === "overdue" && item.makeUp ? "Nachholen" : ITEM_TEXT[item.status]);

/**
 * Kompakte Wochenleiste Mo–So mit Blättern (Pfeile oder Wischen). Heute ist hervorgehoben,
 * trainierte Tage grün, teilweise gelb, geplante mit Ring, verpasste mit gelbem Ring. Antippen zeigt darunter, was an dem Tag war.
 */
export function WeekCalendar({ weeks, currentIndex, today }: { weeks: CalendarWeek[]; currentIndex: number; today: string }) {
  const [index, setIndex] = useState(currentIndex);
  const [selected, setSelected] = useState<string>(today);
  const [dir, setDir] = useState<1 | -1>(1);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const week = weeks[index];
  if (!week) return null;
  const go = (delta: 1 | -1) => {
    const next = index + delta;
    if (next < 0 || next >= weeks.length) return;
    setDir(delta);
    setIndex(next);
    const w = weeks[next];
    setSelected(w.days.some((d) => d.date === today) ? today : w.days[0].date);
  };
  const sunday = week.days[6].date;
  const range =
    week.monday.slice(0, 7) === sunday.slice(0, 7)
      ? `${Number(week.monday.slice(-2))}.–${formatDateDe(sunday, { day: "numeric", month: "short" })}`
      : `${formatDateDe(week.monday, { day: "numeric", month: "short" })} – ${formatDateDe(sunday, { day: "numeric", month: "short" })}`;
  const day = week.days.find((d) => d.date === selected) ?? null;

  return (
    <section aria-label="Trainingskalender" className="mb-4 rounded-card bg-surface p-2">
      <div className="flex items-center gap-1 px-1">
        <button
          type="button"
          onClick={() => go(-1)}
          disabled={index === 0}
          aria-label="Vorherige Woche"
          className="grid h-10 w-10 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-text disabled:opacity-30"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <p className="min-w-0 flex-1 text-center text-[14px] font-semibold" aria-live="polite">
          {index === currentIndex ? "Diese Woche" : `KW ${isoWeek(week.monday)}`}
          <span className="ml-1.5 font-normal text-muted tabular">{range}</span>
        </p>
        {index !== currentIndex ? (
          <button
            type="button"
            onClick={() => {
              setDir(index < currentIndex ? 1 : -1);
              setIndex(currentIndex);
              setSelected(today);
            }}
            className="h-8 rounded-full bg-surface-2 px-3 text-[12px] font-semibold text-text"
          >
            Heute
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => go(1)}
          disabled={index === weeks.length - 1}
          aria-label="Nächste Woche"
          className="grid h-10 w-10 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-text disabled:opacity-30"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>
      <ol
        key={week.monday}
        aria-label={index === currentIndex ? "Aktuelle Woche" : `Woche ab ${formatDateDe(week.monday, { day: "numeric", month: "long" })}`}
        className={cn("mt-1 grid touch-pan-y grid-cols-7 text-center", dir === 1 ? "animate-week-next" : "animate-week-prev")}
        onPointerDown={(e) => (swipe.current = { x: e.clientX, y: e.clientY })}
        onPointerUp={(e) => {
          const s = swipe.current;
          swipe.current = null;
          if (!s) return;
          const dx = e.clientX - s.x;
          if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(e.clientY - s.y) * 1.5) go(dx < 0 ? 1 : -1);
        }}
      >
        {week.days.map((d, i) => {
          const isToday = d.date === today;
          const isSel = d.date === selected;
          return (
            <li key={d.date}>
              <button
                type="button"
                onClick={() => setSelected(d.date)}
                aria-pressed={isSel}
                aria-current={isToday ? "date" : undefined}
                aria-label={`${WEEKDAY_LONG_DE[i]}, ${formatDateDe(d.date, { day: "numeric", month: "long" })}${d.mark ? `: ${MARK_TEXT[d.mark]}` : ""}`}
                className={cn(
                  "mx-auto flex w-full max-w-12 flex-col items-center rounded-xl py-1.5 text-[12px] text-muted transition-colors",
                  isSel && "bg-surface-2 text-text",
                  isToday && "text-primary",
                )}
              >
                {WEEKDAY_SHORT_DE[i]}
                <span className={cn("mt-0.5 grid size-8 place-items-center rounded-full text-[15px] font-bold tabular", isToday ? "bg-primary text-on-primary" : "text-text")}>
                  {Number(d.date.slice(-2))}
                </span>
                <span
                  aria-hidden
                  className={cn(
                    "mt-1 block size-1.5 rounded-full",
                    d.mark === "completed" ? "bg-primary" : d.mark === "partial" ? "bg-warning" : d.mark === "overdue" ? "ring-1 ring-warning" : d.mark === "planned" ? "ring-1 ring-muted" : d.mark === "skipped" ? "bg-muted/40" : "bg-transparent",
                  )}
                />
              </button>
            </li>
          );
        })}
      </ol>
      {day ? (
        <div className="mt-1 border-t border-border px-2 pt-1.5 pb-0.5">
          {day.items.length ? (
            <ul className="space-y-0.5">
              {day.items.map((item, i) => (
                <li key={i}>
                  <DayItem item={item} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-2 text-[13px] text-muted">{day.date > today ? "Nichts geplant." : "Kein Training."}</p>
          )}
        </div>
      ) : null}
    </section>
  );
}

function DayItem({ item }: { item: CalendarItem }) {
  const icon =
    item.status === "completed" ? (
      <Check className="h-4 w-4 text-primary" />
    ) : item.status === "partial" ? (
      <CircleDashed className="h-4 w-4 text-warning" />
    ) : item.status === "aborted" || item.status === "skipped" ? (
      <X className="h-4 w-4 text-muted" />
    ) : item.status === "overdue" ? (
      <span className="grid h-4 w-4 place-items-center">
        <span className="size-2 rounded-full ring-1 ring-warning" />
      </span>
    ) : (
      <span className="grid h-4 w-4 place-items-center">
        <span className="size-2 rounded-full ring-1 ring-muted" />
      </span>
    );
  const body = (
    <>
      {icon}
      <span className="min-w-0 flex-1 truncate font-medium">{item.label}</span>
      <span className={cn("shrink-0 text-[12px]", item.makeUp ? "font-semibold text-warning" : "text-muted")}>{itemText(item)}</span>
      {item.sessionId || item.dayId ? <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-hidden /> : null}
    </>
  );
  const cls = "flex min-h-10 w-full items-center gap-2 rounded-lg px-1 text-left text-[14px]";
  if (item.sessionId)
    return (
      <Link href={`/training/history/${item.sessionId}`} className={cn(cls, "hover:bg-surface-2")}>
        {body}
      </Link>
    );
  if (item.dayId && item.status !== "skipped")
    return (
      <button type="button" onClick={() => openDay(item.dayId!)} className={cn(cls, "hover:bg-surface-2")}>
        {body}
      </button>
    );
  return <div className={cls}>{body}</div>;
}
