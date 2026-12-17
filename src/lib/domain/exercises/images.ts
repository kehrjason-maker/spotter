import { EXERCISE_IMAGE_IDS } from "./image-ids";
import { EXERCISE_IMAGE_VERSION } from "./image-version";
import type { Exercise } from "./types";

/**
 * Anatomische 3D-Übungsbilder: Start- und Endposition, Hauptmuskeln neongrün, Hilfsmuskeln dunkelgrün.
 * Eigene, für Spotter erzeugte Bilder (Prompts: data/exercise-images/prompts.json). Übungen ohne Bild
 * (eigene Übungen, Teile der Bibliothek) zeigen weiterhin das Piktogramm des Bewegungsmusters.
 */
export type ExerciseImage = {
  /** Großes Bild mit Start- und Endposition (Detailseite). */
  full: string;
  /** Quadratische Vorschau der Endposition (Listen, Training). */
  thumb: string;
};

const WITH_IMAGE = new Set(EXERCISE_IMAGE_IDS);

export function exerciseImage(ex: Pick<Exercise, "id" | "supersededBy"> | undefined | null): ExerciseImage | null {
  if (!ex) return null;
  // Zusammengeführte Dubletten zeigen das Bild der kanonischen Übung.
  const id = WITH_IMAGE.has(ex.id) ? ex.id : ex.supersededBy && WITH_IMAGE.has(ex.supersededBy) ? ex.supersededBy : null;
  if (!id) return null;
  const base = `/exercises/${EXERCISE_IMAGE_VERSION}`;
  return { full: `${base}/${id}.webp`, thumb: `${base}/thumb/${id}.webp` };
}
