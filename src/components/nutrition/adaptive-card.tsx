"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, SectionTitle } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { countDe, formatDecimalDe, formatNumberDe } from "@/lib/dates";
import { acceptAdaptiveTarget, undoAdaptiveTarget } from "@/server/target-actions";

export interface AdaptiveProposal {
  currentKcal: number;
  suggestedKcal: number;
  change: number;
  estimatedTdee: number;
  priorTdee: number;
  avgIntakeKcal: number;
  trendKgPerWeek: number;
  loggedDays: number;
  windowDays: number;
  weighIns: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  limits: string[];
}

const signed = (n: number, d = 0) => `${n > 0 ? "+" : n < 0 ? "−" : "±"} ${formatDecimalDe(Math.abs(n), d)}`;

/** Vorschlag zur Anpassung des Kalorienziels aus echten Daten; wird erst nach Bestätigung gespeichert. */
export function AdaptiveProposalCard({ p }: { p: AdaptiveProposal }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Card aria-label="Vorschlag: Kalorienziel anpassen">
      <SectionTitle>Vorschlag: Kalorienziel anpassen</SectionTitle>
      <p className="text-sm">
        Neues Ziel <strong className="tabular">{formatNumberDe(p.suggestedKcal)} kcal</strong> statt {formatNumberDe(p.currentKcal)} kcal ({signed(p.change)} kcal).
      </p>
      <p className="mt-1 text-[13px] text-muted tabular">
        Protein {p.proteinG} g · Kohlenhydrate {p.carbsG} g · Fett {p.fatG} g
      </p>
      <details className="mt-3 text-[13px]">
        <summary className="cursor-pointer font-medium">Warum?</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-muted">
          <li>
            Durchschnittlich {formatNumberDe(p.avgIntakeKcal)} kcal an {p.loggedDays} von {p.windowDays} Tagen, die vollständig erfasst sind.
          </li>
          <li>
            Gewichtstrend {signed(p.trendKgPerWeek, 2)} kg pro Woche ({countDe(p.weighIns, "Messung", "Messungen")}, geglättet).
          </li>
          <li>
            Daraus ergibt sich ein Verbrauch von etwa {formatNumberDe(p.estimatedTdee)} kcal (bisher angenommen: {formatNumberDe(p.priorTdee)} kcal). Die Änderung je Schritt ist auf 250 kcal begrenzt.
          </li>
        </ul>
      </details>
      {p.limits.map((l) => (
        <Notice key={l} tone="warning" className="mt-3">
          {l}
        </Notice>
      ))}
      {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
      <div className="mt-4 flex items-center gap-3">
        <Button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            const res = await acceptAdaptiveTarget(p.suggestedKcal).catch(() => ({ ok: false as const, errors: ["Keine Verbindung."] }));
            if (!res.ok) setError(res.errors.join(" "));
            setBusy(false);
          }}
        >
          Übernehmen
        </Button>
        <p className="text-[13px] text-muted">Gilt ab heute, heute noch rückgängig machbar.</p>
      </div>
    </Card>
  );
}

/** Nach dem Übernehmen: Hinweis mit „Rückgängig“ (nur am selben Tag). */
export function AdaptiveAcceptedNote({ previousKcal, kcal }: { previousKcal: number; kcal: number }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl bg-primary-soft px-3 py-2" role="status">
      <p className="min-w-0 flex-1 text-sm">
        Ziel heute angepasst: {formatNumberDe(previousKcal)} → {formatNumberDe(kcal)} kcal.
      </p>
      <Button
        size="sm"
        variant="secondary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const res = await undoAdaptiveTarget().catch(() => ({ ok: false as const, errors: ["Keine Verbindung."] }));
          if (!res.ok) setError(res.errors.join(" "));
          setBusy(false);
        }}
      >
        Rückgängig
      </Button>
      {error ? <p className="w-full text-sm text-danger">{error}</p> : null}
    </div>
  );
}
