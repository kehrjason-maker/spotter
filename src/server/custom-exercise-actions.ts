"use server";

import { revalidatePath } from "next/cache";
import { customExerciseColumns, customExerciseInput, customMuscleRows, isCustomId, MAX_CUSTOM_EXERCISES, newCustomId, type CustomExerciseInput } from "@/lib/domain/exercises/custom";
import { requireUser } from "@/server/auth";

type Result = { ok: true; id: string } | { ok: false; message: string };

export async function createCustomExercise(input: CustomExerciseInput): Promise<Result> {
  const parsed = customExerciseInput.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Ungültige Angaben." };
  const { supabase, userId } = await requireUser();
  const { count } = await supabase.from("exercises").select("id", { count: "exact", head: true }).eq("owner_id", userId);
  if ((count ?? 0) >= MAX_CUSTOM_EXERCISES) return { ok: false, message: `Du hast bereits ${MAX_CUSTOM_EXERCISES} eigene Übungen angelegt.` };
  const id = newCustomId();
  const d = parsed.data;
  const { error } = await supabase.from("exercises").insert({ id, owner_id: userId, ...customExerciseColumns(d) });
  if (error) return { ok: false, message: "Die Übung konnte nicht gespeichert werden." };
  const { error: mErr } = await supabase.from("exercise_muscles").insert(customMuscleRows(id, d.primary, d.secondary));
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
  const { data, error } = await supabase.from("exercises").update(customExerciseColumns(d)).eq("id", id).eq("owner_id", userId).select("id");
  if (error || !data?.length) return { ok: false, message: "Die Übung wurde nicht gefunden." };
  // Muskel-Zuordnung ersetzen (betrifft nur diese eigene Übung, RLS erzwingt den Besitz)
  await supabase.from("exercise_muscles").delete().eq("exercise_id", id);
  await supabase.from("exercise_muscles").insert(customMuscleRows(id, d.primary, d.secondary));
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
