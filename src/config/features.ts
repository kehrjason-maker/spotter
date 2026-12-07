/**
 * Feature Flags für Nebenfunktionen (Fokus-Audit 2026-12-07, docs/FOCUS_AUDIT.md).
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
} as const;

export type FeatureFlag = keyof typeof FEATURE_FLAGS;

export function isEnabled(flag: FeatureFlag): boolean {
  return FEATURE_FLAGS[flag];
}
