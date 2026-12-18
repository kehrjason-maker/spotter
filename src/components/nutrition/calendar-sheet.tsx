"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import { WEEKDAY_SHORT_DE, addDays } from "@/lib/dates";

const monthFmt = new Intl.DateTimeFormat("de-DE", { month: "long", year: "numeric", timeZone: "UTC" });

/** Monatskalender zur Tageswahl (Montag zuerst). Tage nach `maxDate` sind gesperrt. */
export function CalendarSheet({ open, onClose, value, today, maxDate, onPick }: { open: boolean; onClose: () => void; value: string; today: string; maxDate: string; onPick: (date: string) => void }) {
  const [month, setMonth] = useState(value.slice(0, 7));
  const first = `${month}-01`;
  const weekday = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  const start = addDays(first, -weekday);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const shift = (n: number) => {
    const d = new Date(`${first}T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + n);
    setMonth(d.toISOString().slice(0, 7));
  };
  return (
    <Sheet open={open} onClose={onClose} title="Tag wählen">
      <div className="pb-2">
        <div className="mb-2 flex items-center justify-between">
          <button type="button" onClick={() => shift(-1)} aria-label="Vorheriger Monat" className="grid size-11 place-items-center rounded-full hover:bg-surface-2">
            <ChevronLeft className="size-5" />
          </button>
          <p className="text-[15px] font-semibold capitalize">{monthFmt.format(new Date(`${first}T00:00:00Z`))}</p>
          <button type="button" onClick={() => shift(1)} disabled={`${month}-01` > maxDate} aria-label="Nächster Monat" className="grid size-11 place-items-center rounded-full hover:bg-surface-2 disabled:opacity-30">
            <ChevronRight className="size-5" />
          </button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center" role="grid" aria-label="Kalender">
          {WEEKDAY_SHORT_DE.map((d) => (
            <span key={d} className="py-1 text-[12px] text-muted">
              {d}
            </span>
          ))}
          {cells.map((d) => {
            const inMonth = d.startsWith(month);
            const disabled = d > maxDate;
            return (
              <button
                key={d}
                type="button"
                disabled={disabled}
                onClick={() => {
                  onPick(d);
                  onClose();
                }}
                aria-label={new Date(`${d}T00:00:00Z`).toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}
                aria-current={d === value ? "date" : undefined}
                className={cn(
                  "mx-auto grid size-11 place-items-center rounded-full text-[15px] tabular transition-colors",
                  !inMonth && "text-muted/50",
                  d === value ? "bg-primary font-semibold text-on-primary" : d === today ? "font-semibold text-primary ring-1 ring-primary/50" : "hover:bg-surface-2",
                  disabled && "opacity-30",
                )}
              >
                {Number(d.slice(8))}
              </button>
            );
          })}
        </div>
        {value !== today ? (
          <button
            type="button"
            onClick={() => {
              onPick(today);
              onClose();
            }}
            className="mt-3 h-11 w-full rounded-xl bg-surface-2 text-[15px] font-semibold"
          >
            Zu heute
          </button>
        ) : null}
      </div>
    </Sheet>
  );
}
