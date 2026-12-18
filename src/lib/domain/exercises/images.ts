import { EXERCISE_IMAGE_IDS, TRANSPARENT_DETAILS } from "./image-ids";
import { EXERCISE_IMAGE_VERSION } from "./image-version";
import type { Exercise } from "./types";

const available = new Set(EXERCISE_IMAGE_IDS);
const transparent = new Set(TRANSPARENT_DETAILS);
const paired = new Set(["barbell_bench_press", "pull_up"]);

export function exerciseImage(ex: Pick<Exercise, "id" | "supersededBy"> | undefined | null) {
  if (!ex) return null;
  const id = ex.supersededBy ?? ex.id;
  if (!available.has(id)) return null;
  const base = `/exercises/${EXERCISE_IMAGE_VERSION}`;
  return {
    full: `${base}/${id}.webp`,
    thumb: `${base}/thumb/${id}.webp`,
    paired: paired.has(id),
    fullFilter: transparent.has(id) ? "url(#anatomy-red)" : "url(#anatomy-cutout)",
    thumbFilter: paired.has(id) ? "url(#anatomy-red)" : "url(#anatomy-cutout)",
  };
}
