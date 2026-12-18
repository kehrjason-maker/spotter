"use client";

import { useActionState, useEffect, useOptimistic, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { formatNumberDe } from "@/lib/dates";
import { logWeight, type WeightState } from "@/server/body-actions";

function parseKg(v: FormDataEntryValue | null): number | null {
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) && n >= 20 && n <= 400 ? n : null;
}

/**
 * Gewicht eintragen. Mit `latest` zeigt das Formular den aktuellen Wert selbst an und übernimmt
 * einen neuen Wert sofort (optimistisch). Schlägt das Speichern fehl, springt die Anzeige zurück
 * und die Fehlermeldung erscheint; die Eingabe bleibt dann stehen.
 */
export function WeightForm({
  withDate = false,
  today,
  latest,
  trendText,
  quiet,
  autoFocus,
  onSaved,
  onOptimistic,
}: {
  /** Für eine Anzeige außerhalb des Formulars: neuer heutiger Wert sofort, null nach einem Fehler (zurückspringen). */
  onOptimistic?: (kg: number | null) => void;
  /** Eingabefeld beim Öffnen fokussieren (z. B. nach „+ Gewicht eintragen“). */
  autoFocus?: boolean;
  /** Nach erfolgreichem Speichern (z. B. Ernährungsübersicht neu laden). */
  onSaved?: () => void;
  withDate?: boolean;
  today: string;
  latest?: number | null;
  trendText?: string | null;
  /** Nachgeordnet (z. B. auf „Heute“): Speichern nicht in Grün, damit die Hauptaktion eindeutig bleibt. */
  quiet?: boolean;
}) {
  const [state, action, pending] = useActionState<WeightState, FormData>(logWeight, null);
  const [shown, setShown] = useOptimistic(latest ?? null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.error) onOptimistic?.(null);
    if (state?.ok) {
      ref.current?.reset();
      onSaved?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- nur bei neuem Ergebnis
  }, [state]);
  const showValue = latest !== undefined && shown !== null;
  return (
    <>
      {showValue ? (
        <div className="mb-4 flex items-baseline gap-4">
          <p className="text-3xl font-semibold tabular" aria-live="polite">
            {formatNumberDe(shown, 1)} <span className="text-base font-normal text-muted">kg</span>
          </p>
          {trendText ? <p className="text-sm text-muted tabular">{trendText}</p> : null}
        </div>
      ) : null}
      <form
        ref={ref}
        action={(fd) => {
          const kg = parseKg(fd.get("weightKg"));
          const date = String(fd.get("measuredOn") || today);
          // Sofortige Rückmeldung: nur für den heutigen Wert, der oben angezeigt wird.
          if (kg !== null && date === today) {
            setShown(kg);
            onOptimistic?.(kg);
            if ("vibrate" in navigator) navigator.vibrate?.(10);
          }
          action(fd);
        }}
        className="space-y-2"
        noValidate
      >
        <div className={withDate ? "grid grid-cols-2 gap-2" : "flex gap-2"}>
          <div className="relative min-w-0 flex-1">
            <Input name="weightKg" autoFocus={autoFocus} inputMode="decimal" enterKeyHint="done" placeholder="Gewicht" aria-label="Gewicht in kg" aria-invalid={Boolean(state?.error)} required className="pr-10" />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">kg</span>
          </div>
          {withDate ? <Input name="measuredOn" type="date" defaultValue={today} max={today} aria-label="Datum" className="min-w-0" /> : null}
          <Button type="submit" variant={quiet ? "secondary" : "primary"} disabled={pending} className={withDate ? "col-span-2" : undefined}>
            Speichern
          </Button>
        </div>
        <p aria-live="polite" className={state?.error ? "text-sm text-danger" : "text-sm text-primary"}>
          {pending ? <span className="text-muted">Wird gespeichert …</span> : (state?.error ?? (state?.ok ? "Gespeichert." : ""))}
        </p>
      </form>
    </>
  );
}
