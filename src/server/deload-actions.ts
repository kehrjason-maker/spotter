"use server";

import { revalidatePath } from "next/cache";
import { todayInZone } from "@/lib/dates";
import { endDeloadEarly, newDeloadWeek } from "@/lib/domain/training/deload";
import { requireUser } from "@/server/auth";
import { getProfile } from "@/server/queries";
import { getDeloadState } from "@/server/workout-queries";

export type DeloadResult = { ok: true; endsOn: string | null } | { ok: false; message: string };

function revalidateTraining() {
  revalidatePath("/training");
  revalidatePath("/today");
}

/**
 * Startet eine Entlastungswoche ab heute (sieben Tage). Läuft schon eine, bleibt sie unverändert
 * (doppeltes Tippen legt keine zweite an). Abgeschlossene Trainings werden nicht verändert.
 */
export async function startDeloadWeek(): Promise<DeloadResult> {
  const { supabase, userId } = await requireUser();
  const profile = await getProfile(supabase, userId);
  if (!profile) return { ok: false, message: "Profil nicht gefunden." };
  const today = todayInZone(profile.timezone);
  const state = await getDeloadState(supabase, userId, today);
  if (state.active) return { ok: true, endsOn: state.active.endsOn };
  const week = newDeloadWeek(today);
  const { error } = await supabase.from("deload_weeks").insert({ user_id: userId, starts_on: week.startsOn, ends_on: week.endsOn });
  if (error) {
    console.error("deload_weeks insert", error.message);
    return { ok: false, message: "Starten hat nicht geklappt. Bitte versuche es gleich noch einmal." };
  }
  revalidateTraining();
  return { ok: true, endsOn: week.endsOn };
}

/** Beendet die laufende Entlastungswoche: Ab heute gelten wieder die normalen Vorgaben. */
export async function endDeloadWeek(): Promise<DeloadResult> {
  const { supabase, userId } = await requireUser();
  const profile = await getProfile(supabase, userId);
  if (!profile) return { ok: false, message: "Profil nicht gefunden." };
  const today = todayInZone(profile.timezone);
  const { active } = await getDeloadState(supabase, userId, today);
  if (!active) return { ok: true, endsOn: null };
  const shortened = endDeloadEarly(active, today);
  const { error } = shortened
    ? await supabase.from("deload_weeks").update({ ends_on: shortened.endsOn }).eq("id", active.id).eq("user_id", userId)
    : await supabase.from("deload_weeks").delete().eq("id", active.id).eq("user_id", userId);
  if (error) {
    console.error("deload_weeks end", error.message);
    return { ok: false, message: "Beenden hat nicht geklappt. Bitte versuche es gleich noch einmal." };
  }
  revalidateTraining();
  return { ok: true, endsOn: null };
}
