"use client";

import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { useOptimistic, useState, useTransition } from "react";
import { UndoToast } from "@/components/ui/undo-toast";
import { cn } from "@/lib/cn";
import { formatDateDe, formatNumberDe } from "@/lib/dates";
import type { RateTone } from "@/lib/domain/progress/weight-log";
import { deleteWeight, logWeight } from "@/server/body-actions";

export type WeightLogItem = {
  id: string;
  date: string;
  /** Messwert, deutsch formatiert (auch für „Rückgängig“). */
  weight: string;
  trend: string;
  weeklyRateKg: number | null;
  tone: RateTone;
};
const PAGE = 31;
const COLS = "grid grid-cols-[2.6rem_1fr_1fr_4.6rem_2.5rem] items-center gap-x-1";

const label = (d: string) => formatDateDe(d, { weekday: "short", day: "numeric", month: "short", year: "numeric" });

/**
 * Logbuch der Gewichtseinträge, nach Monaten gruppiert, neueste zuerst: Datum, Messwert, gleitender
 * Durchschnitt und Wochenrate (Farbe relativ zum Ziel). Löschen wirkt sofort und ist 6 Sekunden
 * umkehrbar; „Rückgängig“ speichert denselben Wert für dasselbe Datum erneut.
 */
export function WeightList({ items }: { items: WeightLogItem[] }) {
  const [, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [visible, setVisible] = useState(PAGE);
  const [removed, setRemoved] = useState<WeightLogItem | null>(null);
  const [list, hide] = useOptimistic(items, (cur, id: string) => cur.filter((i) => i.id !== id));

  function remove(i: WeightLogItem) {
    setError(null);
    start(async () => {
      hide(i.id);
      const r = await deleteWeight(i.id);
      if (r.error) setError(r.error);
      else setRemoved(i);
    });
  }
  function undo(i: WeightLogItem) {
    setRemoved(null);
    start(async () => {
      const fd = new FormData();
      fd.set("weightKg", i.weight);
      fd.set("measuredOn", i.date);
      const r = await logWeight(null, fd);
      if (r?.error) setError(`Wiederherstellen fehlgeschlagen: ${r.error}`);
    });
  }

  const months: { key: string; items: WeightLogItem[] }[] = [];
  for (const i of list.slice(0, visible)) {
    const key = i.date.slice(0, 7);
    if (months.at(-1)?.key !== key) months.push({ key, items: [] });
    months.at(-1)!.items.push(i);
  }

  return (
    <>
      {error ? (
        <p className="mb-2 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
      {list.length === 0 ? <p className="rounded-card bg-surface p-4 text-sm text-muted">Noch keine Einträge.</p> : null}
      <div className="space-y-3">
        {months.map((m) => (
          <section key={m.key} aria-label={formatDateDe(`${m.key}-01`, { month: "long", year: "numeric" })} className="rounded-card bg-surface px-4 pb-1 pt-3">
            <h3 className="border-b border-border pb-2 text-[15px] font-semibold">{formatDateDe(`${m.key}-01`, { month: "long", year: "numeric" })}</h3>
            <div className={cn(COLS, "py-2 text-[11px] font-medium leading-tight text-muted")} aria-hidden>
              <span>Datum</span>
              <span className="text-right">Gewicht</span>
              <span className="text-right">Gleitender Ø</span>
              <span className="text-center">Pro Woche</span>
              <span />
            </div>
            <ul className="divide-y divide-border">
              {m.items.map((i) => (
                <li
                  key={i.id}
                  className={cn(COLS, "py-1.5")}
                  aria-label={`${label(i.date)}: ${i.weight} kg, gleitender Durchschnitt ${i.trend} kg${rateText(i.weeklyRateKg)}`}
                >
                  <span className="leading-tight">
                    <span className="block text-[17px] font-semibold tabular">{i.date.slice(8, 10)}</span>
                    <span className="block text-[12px] text-muted">{formatDateDe(i.date, { weekday: "short" })}</span>
                  </span>
                  <span className="text-right text-[16px] font-semibold tabular">{i.weight}</span>
                  <span className="text-right text-[16px] text-muted tabular">{i.trend}</span>
                  <span className="flex justify-center">
                    <RateBadge rate={i.weeklyRateKg} tone={i.tone} />
                  </span>
                  <button
                    type="button"
                    aria-label={`Eintrag vom ${label(i.date)} löschen`}
                    onClick={() => remove(i)}
                    className="grid h-10 w-10 place-items-center justify-self-end rounded-full text-muted hover:bg-surface-2 hover:text-danger"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {list.length > visible ? (
        <button
          type="button"
          onClick={() => setVisible((v) => v + 60)}
          className="mt-2 h-11 w-full rounded-lg text-sm font-medium text-muted hover:bg-surface hover:text-text"
        >
          Ältere anzeigen ({list.length - visible})
        </button>
      ) : null}
      {removed ? <UndoToast text={`Gewicht vom ${label(removed.date)} gelöscht`} onTimeout={() => setRemoved(null)} onUndo={() => undo(removed)} /> : null}
    </>
  );
}

function rateText(rate: number | null) {
  if (rate === null) return "";
  return `, ${rate > 0 ? "plus" : rate < 0 ? "minus" : ""} ${formatNumberDe(Math.abs(rate), 1)} kg pro Woche`;
}

function RateBadge({ rate, tone }: { rate: number | null; tone: RateTone }) {
  if (rate === null) return <span className="text-[13px] text-muted">–</span>;
  const shown = Math.round(Math.abs(rate) * 10) / 10;
  const Icon = shown === 0 ? null : rate > 0 ? ArrowUp : ArrowDown;
  return (
    <span
      className={cn(
        "inline-flex min-w-[3.6rem] items-center justify-center gap-0.5 rounded-lg px-1.5 py-1 text-[14px] font-semibold tabular",
        tone === "toward" ? "bg-primary-soft text-primary" : tone === "away" ? "bg-warning-soft text-warning" : "bg-surface-2 text-muted",
      )}
    >
      {Icon ? <Icon className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden /> : null}
      {formatNumberDe(shown, 1)}
    </span>
  );
}
