/**
 * Feature Flags für Nebenfunktionen (Fokus-Audit 2026-12-07, docs/FOCUS_AUDIT.md).
 *
 * Übersicht aller Funktionen mit Status (verfügbar / experimentell / nicht verfügbar): BETA_READINESS.md.
 *
 * Spotter konzentriert sich auf Trainingstracking, Planerstellung, Progression und Bedienung.
 * Nebenfunktionen werden nicht gelöscht (Code und Nutzerdaten bleiben), sondern hier zentral
 * ein- oder ausgeblendet. Änderungen nur in dieser Datei.
 */
export const FEATURE_FLAGS = {
  /** KI-Coach: nicht gebaut, bisher nur eine „In Vorbereitung“-Seite. Ausgeblendet (CLAUDE.md: keine Platzhalter). */
  aiCoach: false,
  /** Foto-Erfassung als eigener Knopf auf „Heute“. In der Ernährung bleibt sie erreichbar (Freischaltcode). */
  mealScanOnToday: false,
  /**
   * KI-Erfassung (Foto/Sprache) für Konten ohne Freischaltcode als Knopf zeigen (führt zur Code-Eingabe).
   * Closed Beta: aus – gewöhnliche Tester sehen die experimentelle Funktion nicht; mit Code erscheint sie als „Experimentell“.
   */
  aiFoodLockedEntry: false,
} as const;

export type FeatureFlag = keyof typeof FEATURE_FLAGS;

export function isEnabled(flag: FeatureFlag): boolean {
  return FEATURE_FLAGS[flag];
}
