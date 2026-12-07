"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, SectionTitle } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { saveCheckin } from "@/server/workout-actions";

const EFFORT_HINT: Record<number, string> = { 1: "sehr leicht", 3: "leicht", 5: "mittel", 7: "schwer", 9: "sehr schwer", 10: "maximal" };
const ENERGY_LABEL = ["", "sehr schlecht", "schlecht", "okay", "gut", "sehr gut"];

export interface CheckinValue {
  effort: number | null;
  energy: number | null;
  discomfort: string | null;
}

/** Check-in nach dem Training: eigene Einschätzung, ändert keine Trainingswerte und keine Empfehlungen. */
export function Checkin({ sessionId, value }: { sessionId: string; value: CheckinValue }) {
  const router = useRouter();
  const done = value.effort !== null && value.energy !== null;
  const [editing, setEditing] = useState(!done);
  const [effort, setEffort] = useState<number | null>(value.effort);
  const [energy, setEnergy] = useState<number | null>(value.energy);
  const [discomfort, setDiscomfort] = useState(value.discomfort ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!editing && done)
    return (
      <Card>
        <SectionTitle
          action={
            <button type="button" onClick={() => setEditing(true)} className="text-sm text-muted hover:text-text">
              Ändern
            </button>
          }
        >
          Dein Check-in
        </SectionTitle>
        <p className="text-[15px]">
          Anstrengung {value.effort}/10 ({EFFORT_HINT[value.effort as number] ?? ""}) · Energie {ENERGY_LABEL[value.energy as number]}
        </p>
        {value.discomfort ? <p className="mt-1 text-sm text-muted">Beschwerden: {value.discomfort}</p> : null}
      </Card>
    );

  return (
    <Card>
      <SectionTitle>Wie war das Training? <span className="font-normal normal-case text-muted">(optional)</span></SectionTitle>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (effort === null || energy === null) return setError("Bitte Anstrengung und Energie auswählen.");
          setBusy(true);
          setError(null);
          try {
            const res = await saveCheckin({ sessionId, effort, energy, discomfort: discomfort.trim() || null });
            if (!res.ok) return setError(res.message ?? "Speichern fehlgeschlagen.");
            setEditing(false);
            router.refresh();
          } catch {
            setError("Keine Verbindung. Bitte später erneut versuchen.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">Anstrengung insgesamt (1 = sehr leicht, 10 = maximal)</legend>
          <div role="radiogroup" aria-label="Anstrengung" className="grid grid-cols-5 gap-1.5">
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={effort === n}
                aria-label={`Anstrengung ${n}`}
                onClick={() => setEffort(n)}
                className={cn("h-10 rounded-lg text-[15px] font-medium tabular", effort === n ? "bg-primary text-on-primary" : "bg-surface-2")}
              >
                {n}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">Energie und Tagesform</legend>
          <div role="radiogroup" aria-label="Energie" className="grid grid-cols-5 gap-1.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={energy === n}
                onClick={() => setEnergy(n)}
                className={cn("min-h-10 rounded-lg px-1 py-1.5 text-[12px] font-medium leading-tight", energy === n ? "bg-primary text-on-primary" : "bg-surface-2")}
              >
                {ENERGY_LABEL[n]}
              </button>
            ))}
          </div>
        </fieldset>
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium">Schmerzen oder Beschwerden (optional)</span>
          <input
            value={discomfort}
            onChange={(e) => setDiscomfort(e.target.value)}
            maxLength={500}
            className="h-11 w-full rounded-xl border border-border bg-surface-2 px-3 text-[16px] focus:border-primary focus:outline-none"
            placeholder="z. B. linke Schulter beim Drücken"
          />
          <span className="mt-1 block text-xs text-muted">Bei anhaltenden oder starken Schmerzen bitte ärztlich abklären lassen.</span>
        </label>
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <div className="flex gap-2">
          {done ? (
            <Button type="button" variant="secondary" onClick={() => setEditing(false)} disabled={busy}>
              Abbrechen
            </Button>
          ) : null}
          <Button type="submit" className="flex-1" disabled={busy}>
            {busy ? "Wird gespeichert …" : "Check-in speichern"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
