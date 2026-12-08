"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, type ReactNode } from "react";

/**
 * Wählt im Browser zwischen der Standardansicht eines Tabs und einer Ansicht für URL-Parameter.
 *
 * Hintergrund: Die Haupt-Tabs sind mit `"use cache: private"` zwischengespeichert und kommen so schon
 * mit dem Vorladen der Navigation, damit ein Tabwechsel sofort den Inhalt zeigt. Das geht nur für
 * Inhalt, der nicht von der URL abhängt. Seiten mit Parametern (z. B. `?date=`, `?woche=`) rendern
 * deshalb eine zweite, URL-abhängige Variante, die hier nur bei gesetzten Parametern gezeigt wird.
 */
function Switch({ keys, standard, url }: { keys: readonly string[]; standard: ReactNode; url: ReactNode }) {
  const sp = useSearchParams();
  return keys.some((k) => sp.has(k)) ? url : standard;
}

export function UrlVariant({ keys, standard, url }: { keys: readonly string[]; standard: ReactNode; url: ReactNode }) {
  // Kein Inhalt als Fallback: Sonst stünde die Standardansicht beim ersten Laden doppelt im HTML.
  // Im Browser liest useSearchParams synchron, der Fallback erscheint dort nie.
  return (
    <Suspense fallback={null}>
      <Switch keys={keys} standard={standard} url={url} />
    </Suspense>
  );
}

function ParamGate({ name, value, children }: { name: string; value: string; children: ReactNode }) {
  return useSearchParams().get(name) === value ? children : null;
}

/** Zeigt `children` nur, wenn der URL-Parameter `name` den Wert `value` hat (im Browser ausgewertet). */
export function WhenParam({ name, value, children }: { name: string; value: string; children: ReactNode }) {
  return (
    <Suspense fallback={null}>
      <ParamGate name={name} value={value}>
        {children}
      </ParamGate>
    </Suspense>
  );
}
