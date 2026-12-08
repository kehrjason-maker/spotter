/**
 * Doppelte Katalogeinträge: dieselbe Übung unter zwei IDs (Bereinigung 2026-12-07, docs/UX_AUDIT_2.md).
 *
 * Sicheres Zusammenführen ohne Datenmigration:
 * - Beide IDs bleiben gültig. Verlauf, Rekorde, Pläne, Freigaben und Importe mit der alten ID funktionieren weiter.
 * - Die Dublette erscheint nicht mehr in Suche, Bibliothek, Alternativen und Import-Zuordnung.
 *   Ihre Namen werden Synonyme der kanonischen Übung, damit die Suche sie weiter findet.
 * - Verlauf und Statistik je Übung fassen beide IDs zusammen (`exerciseFamily`).
 *
 * Neue Einträge nur hinzufügen, wenn Bewegung, Gerät und Griff wirklich gleich sind (keine Varianten).
 */
export const SUPERSEDED_BY: Readonly<Record<string, string>> = {
  /** „Abduktorenmaschine“ (Studiogeräte) = „Abduktion (Maschine)“ (Kernkatalog, vom Plan-Generator genutzt). */
  hip_abduction_machine: "cable_hip_abduction",
  /** Free Exercise DB „Seated Side Lateral Raise“ = Spotter „Seitheben sitzend (Kurzhantel)“, gleicher deutscher Name. */
  seated_side_lateral_raise: "seated_dumbbell_lateral_raise",
  /** Free Exercise DB „Parallel Bar Dip“ = Kernkatalog „Dips (Barren)“. */
  parallel_bar_dip: "dip",
  /** Free Exercise DB „V-Bar Pulldown“ = Spotter „Latzug mit Neutralgriff (V-Griff)“. */
  v_bar_pulldown: "neutral_grip_lat_pulldown",
  /** Free Exercise DB „Seated Dumbbell Press“ = Kernkatalog „Kurzhantel-Schulterdrücken (sitzend)“. */
  seated_dumbbell_press_fedb: "seated_dumbbell_press",
};

/** Kanonische ID (für Dubletten die zusammengeführte Übung, sonst die ID selbst). */
export function canonicalExerciseId(id: string): string {
  return SUPERSEDED_BY[id] ?? id;
}

const FAMILIES = new Map<string, string[]>();
for (const [dup, canonical] of Object.entries(SUPERSEDED_BY)) FAMILIES.set(canonical, [...(FAMILIES.get(canonical) ?? [canonical]), dup]);

/** Alle IDs, unter denen diese Übung erfasst sein kann (für Verlauf, Rekorde, letzte Leistung). */
export function exerciseFamily(id: string): string[] {
  return FAMILIES.get(canonicalExerciseId(id)) ?? [id];
}
