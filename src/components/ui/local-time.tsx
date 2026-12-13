"use client";

import { useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};

/**
 * Uhrzeit/Datum in der Zeitzone des Geräts. Auf dem Server (läuft in UTC) und beim ersten
 * Hydrieren wird nichts formatiert, danach die lokale Zeit – so entsteht kein Hydrationsfehler
 * (React #418) und nie eine UTC-Uhrzeit in der Oberfläche.
 */
export function LocalTime({ iso, options }: { iso: string; options: Intl.DateTimeFormatOptions }) {
  const text = useSyncExternalStore(
    noopSubscribe,
    () => new Intl.DateTimeFormat("de-DE", options).format(new Date(iso)),
    () => null,
  );
  return <time dateTime={iso}>{text ?? ""}</time>;
}
