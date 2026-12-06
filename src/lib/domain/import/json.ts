/**
 * JSON-Import: Spotter-Planformat sowie Routinen im Format der offiziellen Hevy-API
 * ({ routine }, { routines: [...] } oder ein Array von Routinen).
 */
import { z } from "zod";
import { hevyRoutineSchema, hevyRoutinesToPlan } from "./hevy";
import { spotterPlanSchema, spotterPlanToImported } from "./spotter-format";
import { IMPORT_LIMITS, type ImportedPlan } from "./types";

export class JsonFormatError extends Error {}

export function parsePlanJson(input: string): ImportedPlan {
  if (input.length > IMPORT_LIMITS.maxFileBytes) throw new JsonFormatError("Die Datei ist zu groß (max. 512 KB).");
  let data: unknown;
  try {
    data = JSON.parse(input);
  } catch {
    throw new JsonFormatError("Die Datei ist kein gültiges JSON.");
  }
  const spotter = spotterPlanSchema.safeParse(data);
  if (spotter.success) return spotterPlanToImported(spotter.data, "json");

  const hevy = z
    .union([
      z.object({ routine: hevyRoutineSchema }).transform((d) => [d.routine]),
      z.object({ routines: z.array(hevyRoutineSchema).min(1).max(20) }).transform((d) => d.routines),
      z.array(hevyRoutineSchema).min(1).max(20),
    ])
    .safeParse(data);
  if (hevy.success) {
    const plan = hevyRoutinesToPlan(null, hevy.data);
    return { ...plan, source: "json", notes: ["Format der Hevy-API erkannt."] };
  }
  if (typeof data === "object" && data !== null && (data as { format?: unknown }).format === "spotter-plan")
    throw new JsonFormatError("Die Spotter-Plandatei ist unvollständig oder beschädigt.");
  throw new JsonFormatError("Unbekanntes JSON-Format. Unterstützt: Spotter-Plandatei und Routinen der Hevy-API.");
}
