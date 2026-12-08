/**
 * Cache-Profil der Haupt-Tabs (Heute, Training, Ernährung, Fortschritt) mit `"use cache: private"`.
 *
 * `stale` ab 5 Minuten nimmt den Inhalt in die App Shell auf, die die Navigation vorlädt: Ein Tab ist
 * dann schon vor dem Antippen da. Nichts davon liegt auf dem Server (private Caches werden nur pro
 * Anfrage und im Browser gehalten). Aktuell bleibt der Inhalt durch:
 * - `revalidatePath` in jeder ändernden Server Action (leert den Browser-Cache, Tabs werden neu vorgeladen),
 * - FreshOnReturn (Hintergrund-Aktualisierung beim Zurückkehren, wenn der Stand älter als eine Minute ist).
 */
export const TAB_CACHE = { stale: 300, revalidate: 300, expire: 3600 } as const;

/** Ab diesem Alter lädt ein Tab beim Zurückkehren im Hintergrund neu (FreshOnReturn). */
export const FRESH_MAX_AGE_MS = 60_000;

/**
 * Alter eines angezeigten Stands in ms: Zeit seit Erzeugung auf dem Server (`renderedAt`, ISO), sofern
 * die Uhren von Server und Gerät plausibel zusammenpassen, sonst Zeit seit dem ersten Anzeigen.
 */
export function standAge(renderedAt: string, firstSeenAt: number, now: number): number {
  const local = Math.max(0, now - firstSeenAt);
  const server = now - Date.parse(renderedAt);
  // Gerät mit falsch gehender Uhr (oder ungültiger Zeitstempel): nur die lokale Messung zählt.
  if (!Number.isFinite(server) || server < -5_000 || server > 6 * 3_600_000) return local;
  return Math.max(local, server);
}
