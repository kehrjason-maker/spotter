"use server";

import { revalidatePath } from "next/cache";
import { customExerciseInput, defaultIncrement, isCustomId, type CustomExerciseInput } from "@/lib/domain/exercises/custom";
import { requireUser } from "@/server/auth";

type Result = { ok: true; id: string } | { ok: false; message: string };

function muscleRows(id: string, primary: string[], secondary: string[]) {
  return [
    ...primary.map((m) => ({ exercise_id: id, muscle_id: m, role: "primary" as const })),
    ...secondary.filter((m) => !primary.includes(m)).map((m) => ({ exercise_id: id, muscle_id: m, role: "secondary" as const })),
  ];
}

function columns(d: ReturnType<typeof customExerciseInput.parse>) {
  return {
    name_de: d.nameDe,
    name_en: d.nameDe,
    equipment: d.equipment,
    pattern: d.pattern,
    mechanics: d.pattern === "elbow_flexion" || d.pattern === "elbow_extension" || d.pattern === "shoulder_abduction" ? ("isolation" as const) : ("compound" as const),
    category: d.category,
    instructions_de: d.note,
    load_increment_kg: defaultIncrement(d.equipment, d.loadMode),
    load_mode: d.loadMode === "load" ? null : d.loadMode,
    unilateral: d.unilateral,
  };
}

export async function createCustomExercise(input: CustomExerciseInput): Promise<Result> {
  const parsed = customExerciseInput.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Ungültige Angaben." };
  const { supabase, userId } = await requireUser();
  const { count } = await supabase.from("exercises").select("id", { count: "exact", head: true }).eq("owner_id", userId);
  if ((count ?? 0) >= 300) return { ok: false, message: "Du hast bereits 300 eigene Übungen angelegt." };
  const id = `custom_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const d = parsed.data;
  const { error } = await supabase.from("exercises").insert({ id, owner_id: userId, ...columns(d) });
  if (error) return { ok: false, message: "Die Übung konnte nicht gespeichert werden." };
  const { error: mErr } = await supabase.from("exercise_muscles").insert(muscleRows(id, d.primary, d.secondary));
  if (mErr) {
    await supabase.from("exercises").delete().eq("id", id).eq("owner_id", userId);
    return { ok: false, message: "Die Übung konnte nicht gespeichert werden." };
  }
  revalidatePath("/training/exercises");
  return { ok: true, id };
}

export async function updateCustomExercise(id: string, input: CustomExerciseInput): Promise<Result> {
  if (!isCustomId(id)) return { ok: false, message: "Nur eigene Übungen können bearbeitet werden." };
  const parsed = customExerciseInput.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Ungültige Angaben." };
  const { supabase, userId } = await requireUser();
  const d = parsed.data;
  const { data, error } = await supabase.from("exercises").update(columns(d)).eq("id", id).eq("owner_id", userId).select("id");
  if (error || !data?.length) return { ok: false, message: "Die Übung wurde nicht gefunden." };
  // Muskel-Zuordnung ersetzen (betrifft nur diese eigene Übung, RLS erzwingt den Besitz)
  await supabase.from("exercise_muscles").delete().eq("exercise_id", id);
  await supabase.from("exercise_muscles").insert(muscleRows(id, d.primary, d.secondary));
  revalidatePath("/training/exercises");
  revalidatePath(`/training/exercises/${id}`);
  return { ok: true, id };
}

/**
 * Entfernt eine eigene Übung. Kommt sie schon in Trainings oder Plänen vor, wird sie nur archiviert:
 * der Verlauf bleibt lesbar, in Suche und Auswahl erscheint sie nicht mehr.
 */
export async function removeCustomExercise(id: string): Promise<{ ok: true; archived: boolean } | { ok: false; message: string }> {
  if (!isCustomId(id)) return { ok: false, message: "Nur eigene Übungen können entfernt werden." };
  const { supabase, userId } = await requireUser();
  const [w, p] = await Promise.all([
    supabase.from("workout_exercises").select("id", { count: "exact", head: true }).eq("exercise_id", id),
    supabase.from("planned_exercises").select("id", { count: "exact", head: true }).eq("exercise_id", id),
  ]);
  const used = (w.count ?? 0) + (p.count ?? 0) > 0;
  if (used) {
    const { error } = await supabase.from("exercises").update({ archived_at: new Date().toISOString() }).eq("id", id).eq("owner_id", userId);
    if (error) return { ok: false, message: "Die Übung konnte nicht archiviert werden." };
  } else {
    const { error } = await supabase.from("exercises").delete().eq("id", id).eq("owner_id", userId);
    if (error) return { ok: false, message: "Die Übung konnte nicht gelöscht werden." };
  }
  revalidatePath("/training/exercises");
  return { ok: true, archived: used };
}

export async function restoreCustomExercise(id: string): Promise<Result> {
  const { supabase, userId } = await requireUser();
  const { error } = await supabase.from("exercises").update({ archived_at: null }).eq("id", id).eq("owner_id", userId);
  if (error) return { ok: false, message: "Die Übung konnte nicht wiederhergestellt werden." };
  revalidatePath("/training/exercises");
  return { ok: true, id };
}
