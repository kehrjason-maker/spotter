import "server-only";

/**
 * Startet eine Abfrage sofort, ohne auf vorherige zu warten (z. B. parallel zum Profil, das nur für
 * die Zeitzone gebraucht wird). Der Fehler bleibt erhalten und wird beim späteren `await` geworfen;
 * endet die Seite vorher (Umleitung), gilt er nicht als unbehandelt.
 */
export function early<T>(p: Promise<T>): Promise<T> {
  p.catch(() => {});
  return p;
}
