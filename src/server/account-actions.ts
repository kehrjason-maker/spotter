"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { requireUser } from "@/server/auth";

export type SimpleState = { error?: string; message?: string } | null;

export async function redeemPromo(_: SimpleState, form: FormData): Promise<SimpleState> {
  const { supabase } = await requireUser();
  const code = z.string().trim().min(3).max(40).safeParse(form.get("code"));
  if (!code.success) return { error: "Bitte gib einen Gutscheincode ein." };
  // Freischaltcode für eine Funktion (z. B. Foto-Erfassung)?
  const feature = await supabase.rpc("redeem_feature_code", { p_code: code.data });
  if (!feature.error) {
    revalidatePath("/profile");
    return { message: "KI-Erfassung freigeschaltet (Foto und Sprache). Du findest sie unter Ernährung → „Essen fotografieren“ bzw. „Essen einsprechen“." };
  }
  if (feature.error.message.includes("already_unlocked")) return { error: "Die KI-Erfassung (Foto und Sprache) ist bei dir bereits freigeschaltet." };
  if (feature.error.message.includes("code_exhausted")) return { error: "Dieser Code wurde bereits zu oft eingelöst." };
  const { data, error } = await supabase.rpc("redeem_promo_code", { p_code: code.data });
  if (error) {
    const map: Record<string, string> = {
      invalid_code: "Dieser Code ist ungültig oder abgelaufen.",
      code_exhausted: "Dieser Code wurde bereits zu oft eingelöst.",
      already_redeemed: "Du hast diesen Code bereits eingelöst.",
    };
    const key = Object.keys(map).find((k) => error.message.includes(k));
    return { error: key ? map[key] : "Einlösen fehlgeschlagen." };
  }
  const endsAt = (data as { ends_at: string }[] | null)?.[0]?.ends_at;
  revalidatePath("/profile");
  return { message: endsAt ? `Spotter Pro ist aktiv bis ${new Date(endsAt).toLocaleDateString("de-DE")}.` : "Code eingelöst." };
}

export async function deleteAccount(_: SimpleState, form: FormData): Promise<SimpleState> {
  const { supabase, userId } = await requireUser();
  if (String(form.get("confirm") ?? "").trim().toUpperCase() !== "LÖSCHEN") {
    return { error: "Bitte tippe LÖSCHEN zur Bestätigung." };
  }
  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return { error: "Kontolöschung ist auf diesem Server nicht konfiguriert." };
  }
  // Fortschrittsfotos liegen ggf. im Storage – vor der Kontolöschung entfernen (Phase 5).
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) return { error: "Löschen fehlgeschlagen. Bitte versuche es erneut." };
  await supabase.auth.signOut();
  redirect("/welcome?deleted=1");
}
