"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { addDays, todayInZone, weekStart } from "@/lib/dates";
import { requireUser } from "@/server/auth";
import { getActivePlan, getProfile } from "@/server/queries";

export type ScheduleResult = { ok: true } | { ok: false; message: string };

const input = z.object({
  trainingDayId: z.uuid(),
  action: z.enum(["skip", "move", "reset"]),
  movedTo: z.iso.date().nullable().optional(),
});

/**
 * Überspringt oder verschiebt einen Tag des aktiven Plans – nur für die laufende Woche.
 * Der Plan selbst bleibt unverändert; „reset“ nimmt die Änderung zurück.
 */
export async function changeTrainingDay(raw: unknown): Promise<ScheduleResult> {
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ok: false, message: "Ungültige Angabe." };
  const { trainingDayId, action, movedTo } = parsed.data;
  const { supabase, userId } = await requireUser();
  const [profile, plan] = await Promise.all([getProfile(supabase, userId), getActivePlan(supabase, userId)]);
  if (!profile || !plan) return { ok: false, message: "Kein aktiver Plan." };
  const day = plan.version.training_days.find((d) => d.id === trainingDayId);
  if (!day || (action === "move" && day.weekday === null)) return { ok: false, message: "Dieser Tag ist nicht fest eingeplant." };
  const today = todayInZone(profile.timezone);
  const monday = weekStart(today);

  if (action === "reset") {
    const { error } = await supabase.from("training_day_overrides").delete().eq("user_id", userId).eq("training_day_id", trainingDayId).eq("week_start", monday);
    if (error) return { ok: false, message: "Zurücksetzen fehlgeschlagen." };
  } else {
    if (action === "move") {
      if (!movedTo || movedTo < today || movedTo >= addDays(monday, 7)) return { ok: false, message: "Verschieben geht nur auf heute bis Sonntag dieser Woche." };
    }
    const row = { user_id: userId, training_day_id: trainingDayId, week_start: monday, action, moved_to: action === "move" ? movedTo : null };
    const { error } = await supabase.from("training_day_overrides").upsert(row, { onConflict: "training_day_id,week_start" });
    if (error) return { ok: false, message: "Speichern fehlgeschlagen." };
  }
  revalidatePath("/training");
  revalidatePath("/today");
  return { ok: true };
}
