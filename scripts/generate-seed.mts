/**
 * Erzeugt supabase/seed.sql aus den TypeScript-Stammdaten (Single Source of Truth).
 * Aufruf: pnpm db:seed:generate
 */
import { writeFileSync } from "node:fs";
import { EXERCISES } from "../src/lib/domain/exercises/catalog";
import { MUSCLES, MUSCLE_LABELS_DE, MUSCLE_SIZE } from "../src/lib/domain/muscles";

const q = (v: string | null | undefined) => (v === null || v === undefined ? "null" : `'${v.replace(/'/g, "''")}'`);
const arr = (a: readonly string[]) => (a.length ? `array[${a.map(q).join(",")}]::text[]` : "'{}'::text[]");

const lines: string[] = [
  "-- AUTOMATISCH ERZEUGT durch scripts/generate-seed.ts – nicht manuell bearbeiten.",
  "begin;",
  "insert into public.muscle_groups (id, name_de, size) values",
  MUSCLES.map((m) => `  (${q(m)}, ${q(MUSCLE_LABELS_DE[m])}, ${q(MUSCLE_SIZE[m])})`).join(",\n") +
    "\non conflict (id) do update set name_de = excluded.name_de, size = excluded.size;",
  "",
  "insert into public.data_sources (id, name, ai_sharing_allowed, notes) values",
  [
    "('manual', 'Manuelle Eingabe', true, 'Vom Nutzer selbst erfasst')",
    "('spotter', 'Spotter', true, 'Von Spotter berechnet')",
    "('garmin', 'Garmin Connect', false, 'KI-Weitergabe gesperrt bis zur rechtlichen Prüfung der Garmin-Programmbedingungen')",
    "('google_health', 'Google Health API', false, 'KI-Weitergabe gesperrt bis zur Prüfung der Google-API-Richtlinien')",
    "('health_connect', 'Android Health Connect', false, 'Nur nativ verfügbar')",
    "('apple_health', 'Apple Health', false, 'Nur nativ über HealthKit verfügbar')",
  ]
    .map((s) => "  " + s)
    .join(",\n") + "\non conflict (id) do update set name = excluded.name, notes = excluded.notes;",
  "",
];

for (const e of EXERCISES) {
  lines.push(
    `insert into public.exercises (id, name_de, name_en, synonyms, equipment, pattern, mechanics, category, difficulty, instructions_de, common_mistakes_de, alternatives, joint_stress, load_increment_kg) values (${[
      q(e.id),
      q(e.nameDe),
      q(e.nameEn),
      arr(e.synonyms),
      arr(e.equipment),
      q(e.pattern),
      q(e.mechanics),
      q(e.category),
      e.difficulty,
      q(e.instructionsDe),
      arr(e.commonMistakesDe),
      arr(e.alternatives),
      arr(e.jointStress),
      e.loadIncrementKg,
    ].join(", ")}) on conflict (id) do update set name_de = excluded.name_de, name_en = excluded.name_en, synonyms = excluded.synonyms, equipment = excluded.equipment, pattern = excluded.pattern, mechanics = excluded.mechanics, category = excluded.category, difficulty = excluded.difficulty, instructions_de = excluded.instructions_de, common_mistakes_de = excluded.common_mistakes_de, alternatives = excluded.alternatives, joint_stress = excluded.joint_stress, load_increment_kg = excluded.load_increment_kg;`,
  );
}
// Nur die Kernübungen neu setzen; die Bibliothek (Migration 0010) bleibt unberührt.
lines.push(`delete from public.exercise_muscles where exercise_id in (${EXERCISES.map((e) => q(e.id)).join(", ")});`);
const rows: string[] = [];
for (const e of EXERCISES) {
  for (const m of e.primary) rows.push(`(${q(e.id)}, ${q(m)}, 'primary')`);
  for (const m of e.secondary) if (!e.primary.includes(m)) rows.push(`(${q(e.id)}, ${q(m)}, 'secondary')`);
}
lines.push(`insert into public.exercise_muscles (exercise_id, muscle_id, role) values\n  ${rows.join(",\n  ")};`);
lines.push("");
lines.push("-- Beispiel-Gutschein: 3 Monate Spotter Pro (nur lokale Entwicklung; produktiv über Admin anlegen)");
lines.push("insert into public.promo_codes (code, duration_days, max_redemptions) values ('SPOTTER3M', 90, 100) on conflict do nothing;");
lines.push("commit;");

writeFileSync(new URL("../supabase/seed.sql", import.meta.url), lines.join("\n") + "\n");
console.log(`seed.sql geschrieben: ${EXERCISES.length} Übungen`);
