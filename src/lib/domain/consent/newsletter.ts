/**
 * Newsletter-Einwilligung (E-Mail mit Neuigkeiten, Angeboten und Updates).
 *
 * DSGVO/UWG: freiwillig, nicht vorausgewählt, getrennt von Nutzungsbedingungen,
 * mit Zeitpunkt und Textversion gespeichert, jederzeit widerrufbar.
 * Ändert sich der Text, wird die Version erhöht und der alte Text in docs/NEWSLETTER.md aufbewahrt.
 */
export const NEWSLETTER_CONSENT_VERSION = "2026-12-newsletter-1";

export const NEWSLETTER_CONSENT_TEXT =
  "Ja, ich möchte den Spotter-Newsletter per E-Mail erhalten: Neuigkeiten, Angebote und Updates zur App. Freiwillig und jederzeit im Profil oder über den Abmeldelink im Newsletter widerrufbar.";

export type ConsentRow = { granted: boolean; version: string; created_at: string };

/** Zustand aus der jüngsten Einwilligungszeile. Keine Zeile = nie eingewilligt. */
export function newsletterState(latest: ConsentRow | null): { subscribed: boolean; since: string | null; version: string | null } {
  if (!latest) return { subscribed: false, since: null, version: null };
  return { subscribed: latest.granted === true, since: latest.granted ? latest.created_at : null, version: latest.version };
}

/** Wert eines HTML-Kontrollkästchens: nur ein ausdrückliches Häkchen zählt als Einwilligung. */
export function optedIn(formValue: FormDataEntryValue | null): boolean {
  return formValue === "on";
}
