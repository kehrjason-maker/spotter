"use server";

import { z } from "zod";
import { PORTION_LIMITS, type UserPortion } from "@/lib/domain/nutrition/portions";
import { currentUser } from "@/server/auth";

type Row = { id: string; food_key: string; label: string; grams: number | string };
const toPortion = (r: Row): UserPortion => ({ id: r.id, foodKey: r.food_key, label: r.label, grams: Number(r.grams), estimated: false });

/** Alle eigenen Portionen (wenige Dutzend Zeilen; einmal je Sitzung geladen). */
export async function listMyPortions(): Promise<UserPortion[]> {
  const user = await currentUser();
  if (!user) return [];
  const { data } = await user.supabase.from("user_food_portions").select("id, food_key, label, grams").order("created_at").limit(1000);
  return ((data ?? []) as Row[]).map(toPortion);
}

const input = z.object({
  foodKey: z.string().min(3).max(140),
  label: z.string().trim().min(1, "Bitte eine Bezeichnung angeben.").max(PORTION_LIMITS.maxLabel),
  grams: z.number().positive("Bitte die Menge in Gramm angeben.").max(PORTION_LIMITS.maxGrams),
});

export async function addMyPortion(raw: z.input<typeof input>): Promise<{ ok: true; portion: UserPortion } | { ok: false; message: string }> {
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Angaben ungültig." };
  const user = await currentUser();
  if (!user) return { ok: false, message: "Bitte melde dich erneut an." };
  const f = parsed.data;
  const { count } = await user.supabase.from("user_food_portions").select("id", { count: "exact", head: true }).eq("food_key", f.foodKey);
  if ((count ?? 0) >= PORTION_LIMITS.maxPerFood) return { ok: false, message: `Höchstens ${PORTION_LIMITS.maxPerFood} eigene Portionen je Lebensmittel.` };
  const { data, error } = await user.supabase
    .from("user_food_portions")
    .upsert({ user_id: user.userId, food_key: f.foodKey, label: f.label, grams: Math.round(f.grams * 100) / 100 }, { onConflict: "user_id,food_key,label" })
    .select("id, food_key, label, grams")
    .single();
  if (error) {
    console.error("addMyPortion", error.message);
    return { ok: false, message: "Speichern fehlgeschlagen." };
  }
  return { ok: true, portion: toPortion(data as Row) };
}

export async function deleteMyPortion(id: string): Promise<{ ok: boolean }> {
  if (!z.uuid().safeParse(id).success) return { ok: false };
  const user = await currentUser();
  if (!user) return { ok: false };
  const { error } = await user.supabase.from("user_food_portions").delete().eq("id", id);
  return { ok: !error };
}
