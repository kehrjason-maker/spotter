"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth";
import { todayInZone, addDays } from "@/lib/dates";

export type WeightState = { error?: string; ok?: boolean } | null;

const schema = z.object({
  weightKg: z.coerce.number({ error: "Bitte gib ein Gewicht ein." }).min(20, "Bitte prüfe den Wert.").max(400, "Bitte prüfe den Wert."),
  measuredOn: z.iso.date().optional(),
});

export async function logWeight(_: WeightState, form: FormData): Promise<WeightState> {
  const { supabase, userId } = await requireUser();
  const parsed = schema.safeParse({
    weightKg: String(form.get("weightKg") ?? "").replace(",", "."),
    measuredOn: form.get("measuredOn") || undefined,
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { data: profile } = await supabase.from("profiles").select("timezone").eq("id", userId).single();
  const today = todayInZone(profile?.timezone ?? "Europe/Berlin");
  const date = parsed.data.measuredOn ?? today;
  if (date > today) return { error: "Das Datum liegt in der Zukunft." };
  if (date < addDays(today, -365 * 5)) return { error: "Das Datum liegt zu weit zurück." };
  const { error } = await supabase
    .from("weight_logs")
    .upsert({ user_id: userId, measured_on: date, weight_kg: parsed.data.weightKg, source: "manual" }, { onConflict: "user_id,measured_on,source" });
  if (error) return { error: "Speichern fehlgeschlagen. Bitte versuche es erneut." };
  revalidatePath("/today");
  revalidatePath("/progress");
  revalidatePath("/nutrition", "layout");
  return { ok: true };
}

export async function deleteWeight(id: string): Promise<{ error?: string }> {
  const { supabase, userId } = await requireUser();
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { error: "Ungültiger Eintrag." };
  const { error } = await supabase.from("weight_logs").delete().eq("id", parsed.data).eq("user_id", userId);
  if (error) return { error: "Löschen fehlgeschlagen." };
  revalidatePath("/today");
  revalidatePath("/progress");
  revalidatePath("/nutrition", "layout");
  return {};
}
