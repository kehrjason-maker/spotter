"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { currentUser } from "@/server/auth";

type Result = { ok: true; codes?: string[] } | { ok: false; message: string };

async function adminUser() {
  const user = await currentUser();
  if (!user) return null;
  const { data } = await user.supabase.rpc("is_app_admin");
  return data === true ? user : null;
}

const invitesSchema = z.object({
  count: z.coerce.number().int().min(1).max(50),
  maxUses: z.coerce.number().int().min(1).max(100),
  validDays: z.coerce.number().int().min(1).max(365),
  note: z.string().trim().max(120).transform((s) => s || null),
});

/** Einladungscodes erzeugen (Datenbankfunktion prüft die Admin-Rolle erneut). */
export async function createBetaInvites(input: unknown): Promise<Result> {
  const parsed = invitesSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Ungültige Angabe." };
  const user = await adminUser();
  if (!user) return { ok: false, message: "Keine Berechtigung." };
  const d = parsed.data;
  const { data, error } = await user.supabase.rpc("admin_create_beta_invites", { p_count: d.count, p_max_uses: d.maxUses, p_valid_days: d.validDays, p_note: d.note });
  if (error) return { ok: false, message: "Codes konnten nicht erstellt werden." };
  revalidatePath("/admin");
  return { ok: true, codes: (data as string[]) ?? [] };
}

export async function setBetaInviteActive(code: string, active: boolean): Promise<Result> {
  const user = await adminUser();
  if (!user || !z.string().min(6).max(40).safeParse(code).success) return { ok: false, message: "Keine Berechtigung." };
  const { error } = await user.supabase.rpc("admin_set_beta_invite_active", { p_code: code, p_active: active });
  if (error) return { ok: false, message: "Änderung fehlgeschlagen." };
  revalidatePath("/admin");
  return { ok: true };
}

const settingsSchema = z.object({ inviteRequired: z.boolean(), maxMembers: z.coerce.number().int().min(1).max(10000).nullable() });

export async function updateBetaSettings(input: unknown): Promise<Result> {
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Ungültige Angabe." };
  const user = await adminUser();
  if (!user) return { ok: false, message: "Keine Berechtigung." };
  const { error } = await user.supabase.rpc("admin_update_beta_settings", { p_invite_required: parsed.data.inviteRequired, p_max_members: parsed.data.maxMembers });
  if (error) return { ok: false, message: "Speichern fehlgeschlagen." };
  revalidatePath("/admin");
  return { ok: true };
}

const statusSchema = z.object({ id: z.uuid(), status: z.enum(["new", "planned", "done", "wontfix"]) });

export async function setFeedbackStatus(input: unknown): Promise<Result> {
  const parsed = statusSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Ungültige Angabe." };
  const user = await adminUser();
  if (!user) return { ok: false, message: "Keine Berechtigung." };
  const { error } = await user.supabase.rpc("admin_set_feedback_status", { p_id: parsed.data.id, p_status: parsed.data.status });
  if (error) return { ok: false, message: "Speichern fehlgeschlagen." };
  revalidatePath("/admin");
  return { ok: true };
}
