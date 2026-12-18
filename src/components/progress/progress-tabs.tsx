"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";

type View = "kraft" | "gewicht";
const PARAM = "ansicht";

/**
 * „Kraft | Gewicht“ oben auf „Fortschritt“. Beide Ansichten sind schon gerendert (zwischengespeicherter Tab);
 * der Wechsel ändert nur `?ansicht=` per replaceState, ohne Serveranfrage. Alte Links auf `#weight` öffnen „Gewicht“.
 */
export function ProgressTabs(props: { strength: ReactNode; weight: ReactNode }) {
  return (
    <Suspense fallback={<Tabs {...props} view="kraft" onSelect={() => undefined} />}>
      <UrlTabs {...props} />
    </Suspense>
  );
}

function UrlTabs({ strength, weight }: { strength: ReactNode; weight: ReactNode }) {
  const param = useSearchParams().get(PARAM);
  const [hashWeight, setHashWeight] = useState(false);
  // Zuletzt gewählte Ansicht: Wer über die Tableiste zurückkommt (/progress ohne Parameter), landet wieder dort.
  const [last, setLast] = useState<View>("kraft");
  // Im Effekt statt im Initialwert: Die Seite bleibt beim Tabwechsel verborgen erhalten (<Activity>),
  // Effekte laufen beim erneuten Anzeigen aber neu.
  useEffect(() => {
    const read = () => setHashWeight(window.location.hash === "#weight");
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  // Direkt geöffnete Links (?ansicht=gewicht) zählen ebenfalls als zuletzt gewählt (Zustand beim Rendern angleichen).
  const fromParam: View | null = param === null ? null : param === "gewicht" ? "gewicht" : "kraft";
  if (fromParam && fromParam !== last) setLast(fromParam);
  const view: View = param === "gewicht" || (param === null && (hashWeight || last === "gewicht")) ? "gewicht" : "kraft";
  const select = (v: View) => {
    const url = new URL(window.location.href);
    url.hash = "";
    if (v === "gewicht") url.searchParams.set(PARAM, "gewicht");
    else url.searchParams.delete(PARAM);
    setHashWeight(false);
    setLast(v);
    window.history.replaceState(null, "", url);
  };
  return <Tabs strength={strength} weight={weight} view={view} onSelect={select} />;
}

function Tabs({ strength, weight, view, onSelect }: { strength: ReactNode; weight: ReactNode; view: View; onSelect: (v: View) => void }) {
  const tab = (v: View, label: string) => (
    <button
      type="button"
      role="tab"
      id={`progress-tab-${v}`}
      aria-selected={view === v}
      aria-controls={`progress-panel-${v}`}
      onClick={() => onSelect(v)}
      className={cn("h-10 rounded-[10px] text-[15px] font-semibold transition-colors", view === v ? "bg-surface-2 text-text shadow-sm" : "text-muted hover:text-text")}
    >
      {label}
    </button>
  );
  return (
    <>
      <div role="tablist" aria-label="Fortschritt" className="mb-5 grid grid-cols-2 gap-1 rounded-xl bg-surface p-1">
        {tab("kraft", "Kraft")}
        {tab("gewicht", "Gewicht")}
      </div>
      <div role="tabpanel" id="progress-panel-kraft" aria-labelledby="progress-tab-kraft" hidden={view !== "kraft"}>
        {strength}
      </div>
      <div role="tabpanel" id="progress-panel-gewicht" aria-labelledby="progress-tab-gewicht" hidden={view !== "gewicht"}>
        {weight}
      </div>
    </>
  );
}
