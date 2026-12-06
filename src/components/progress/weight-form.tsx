"use client";

import { useActionState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { logWeight, type WeightState } from "@/server/body-actions";

export function WeightForm({ withDate = false, today }: { withDate?: boolean; today: string }) {
  const [state, action, pending] = useActionState<WeightState, FormData>(logWeight, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) {
      ref.current?.reset();
      if ("vibrate" in navigator) navigator.vibrate?.(10);
    }
  }, [state]);
  return (
    <form ref={ref} action={action} className="space-y-2" noValidate>
      <div className={withDate ? "grid grid-cols-2 gap-2" : "flex gap-2"}>
        <div className="relative min-w-0 flex-1">
          <Input name="weightKg" inputMode="decimal" placeholder="Gewicht" aria-label="Gewicht in kg" aria-invalid={Boolean(state?.error)} required className="pr-10" />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">kg</span>
        </div>
        {withDate ? <Input name="measuredOn" type="date" defaultValue={today} max={today} aria-label="Datum" className="min-w-0" /> : null}
        <Button type="submit" disabled={pending} className={withDate ? "col-span-2" : undefined}>
          {pending ? "…" : "Speichern"}
        </Button>
      </div>
      <p aria-live="polite" className={state?.error ? "text-sm text-danger" : "text-sm text-primary"}>
        {state?.error ?? (state?.ok ? "Gespeichert." : "")}
      </p>
    </form>
  );
}
