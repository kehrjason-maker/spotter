"use client";

import { Plus } from "lucide-react";
import { useOptimistic, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatDateDe, formatNumberDe } from "@/lib/dates";
import { WeightForm } from "./weight-form";

/**
 * Blickfang und Hauptaktion der Gewichtsansicht: letzter Wert groß, darunter „+ Gewicht eintragen“
 * (öffnet das Formular, Datum wählbar). Ein neuer heutiger Wert erscheint sofort, schon vor der
 * Serverantwort (useOptimistic in derselben Aktion); schlägt das Speichern fehl, springt die Anzeige zurück.
 */
export function WeightEntry({ today, latest, note }: { today: string; latest: { kg: number; date: string } | null; note?: string | null }) {
  const [open, setOpen] = useState(false);
  // Optimistisch innerhalb der Formular-Aktion: gilt bis zur Serverantwort, bei einem Fehler springt es von selbst zurück.
  const [shown, setShown] = useOptimistic<{ kg: number; date: string } | null, number>(latest, (_, kg) => ({ kg, date: today }));
  return (
    <section aria-labelledby="weight-latest">
      <p id="weight-latest" className="text-[13px] font-semibold uppercase tracking-wide text-muted">
        Letzter Wert
      </p>
      {shown ? (
        <>
          <p className="mt-1 text-[40px] font-bold leading-none tracking-tight tabular" aria-live="polite">
            {formatNumberDe(shown.kg, 1)} <span className="text-[18px] font-medium text-muted">kg</span>
          </p>
          <p className="mt-1.5 text-[14px] text-muted">
            {shown.date === today ? "Heute" : formatDateDe(shown.date, { weekday: "short", day: "numeric", month: "short" })}
            {note ? ` · ${note}` : ""}
          </p>
        </>
      ) : (
        <p className="mt-1 text-[15px] text-muted">Noch kein Gewicht eingetragen.</p>
      )}
      <div className="mt-4">
        {open ? (
          <div className="rounded-card bg-surface p-4" role="group" aria-label="Gewicht eintragen">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-[15px] font-semibold">Gewicht eintragen</p>
              <button type="button" onClick={() => setOpen(false)} className="h-10 rounded-lg px-2 text-[14px] font-medium text-muted hover:text-text">
                Fertig
              </button>
            </div>
            <WeightForm withDate today={today} autoFocus onOptimistic={(kg) => (kg === null ? undefined : setShown(kg))} />
          </div>
        ) : (
          <Button size="lg" className="w-full" onClick={() => setOpen(true)}>
            <Plus className="h-5 w-5" /> Gewicht eintragen
          </Button>
        )}
      </div>
    </section>
  );
}
