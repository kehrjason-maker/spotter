"use client";

import { BatteryCharging } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { formatDateDe } from "@/lib/dates";
import { DELOAD_DAYS, DELOAD_EXTRA_RIR, DELOAD_REP_REDUCTION } from "@/lib/domain/training/deload";
import { endDeloadWeek, startDeloadWeek } from "@/server/deload-actions";

const until = (iso: string) => formatDateDe(iso, { weekday: "short", day: "numeric", month: "short" });

/** Was die Entlastungswoche ändert (gleiche Regeln wie `deloadTemplate`). */
function Rules() {
  return (
    <ul className="list-disc space-y-1 pl-5 text-[14px]">
      <li>Gleiche Übungen und gleiches Gewicht wie zuletzt</li>
      <li>Halbe Satzzahl (aufgerundet)</li>
      <li>
        {DELOAD_EXTRA_RIR} Wiederholungen mehr in Reserve (je Satz {DELOAD_REP_REDUCTION} Wdh. weniger als zuletzt)
      </li>
      <li>Diese Woche zählt nicht für Steigerungen; danach geht es mit deinen Empfehlungen weiter</li>
    </ul>
  );
}

function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<{ ok: boolean; message?: string }>, after: () => void) =>
    start(async () => {
      setError(null);
      const res = await fn().catch(() => ({ ok: false, message: "Keine Verbindung. Bitte versuche es gleich noch einmal." }));
      if (!res.ok) return setError(res.message ?? "Das hat nicht geklappt.");
      after();
      router.refresh();
    });
  return { pending, error, run };
}

/** Rückfrage „Entlastungswoche starten?“ mit Erklärung (aus Karte, Planmenü und Tagesmenü). */
export function DeloadStartSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { pending, error, run } = useAction();
  return (
    <Sheet open={open} onClose={() => !pending && onClose()} title="Entlastungswoche starten?">
      <div className="space-y-4">
        <p className="text-[15px]">Für {DELOAD_DAYS} Tage ab heute trainierst du leichter, damit sich Muskeln und Gelenke erholen:</p>
        <Rules />
        <p className="text-[13px] text-muted">Dein Plan bleibt unverändert. Du kannst die Woche jederzeit vorzeitig beenden.</p>
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <Button size="lg" className="w-full" disabled={pending} onClick={() => run(startDeloadWeek, onClose)}>
          {pending ? "Wird gestartet …" : "Entlastungswoche starten"}
        </Button>
        <Button size="lg" variant="ghost" className="w-full" disabled={pending} onClick={onClose}>
          Abbrechen
        </Button>
      </div>
    </Sheet>
  );
}

/** Knopf „Entlastungswoche starten“ mit Rückfrage. */
export function DeloadStartButton({ variant = "secondary", className }: { variant?: "primary" | "secondary" | "ghost"; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={variant} className={className} onClick={() => setOpen(true)}>
        <BatteryCharging className="h-4 w-4" /> Entlastungswoche starten
      </Button>
      <DeloadStartSheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** Hinweis während der Entlastungswoche mit „Vorzeitig beenden“. */
export function DeloadBanner({ endsOn }: { endsOn: string }) {
  const [open, setOpen] = useState(false);
  const { pending, error, run } = useAction();
  return (
    <section aria-label="Entlastungswoche läuft" className="rounded-card border border-border bg-surface p-4">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-text">
          <BatteryCharging className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[16px] font-semibold">Entlastungswoche bis {until(endsOn)}</p>
          <p className="mt-0.5 text-[13px] text-muted">Halbe Sätze, gleiches Gewicht, {DELOAD_EXTRA_RIR} Wdh. mehr in Reserve. Zählt nicht für Steigerungen.</p>
        </div>
      </div>
      <Button variant="ghost" size="sm" className="mt-2" onClick={() => setOpen(true)}>
        Vorzeitig beenden
      </Button>
      <Sheet open={open} onClose={() => !pending && setOpen(false)} title="Entlastungswoche beenden?">
        <div className="space-y-4">
          <p className="text-[15px]">Ab heute gelten wieder die normalen Sätze und Empfehlungen deines Plans. Trainings dieser Woche bleiben als Entlastung gespeichert.</p>
          {error ? <Notice tone="danger">{error}</Notice> : null}
          <Button size="lg" className="w-full" disabled={pending} onClick={() => run(endDeloadWeek, () => setOpen(false))}>
            {pending ? "Wird beendet …" : "Beenden"}
          </Button>
          <Button size="lg" variant="ghost" className="w-full" disabled={pending} onClick={() => setOpen(false)}>
            Weiter entlasten
          </Button>
        </div>
      </Sheet>
    </section>
  );
}
