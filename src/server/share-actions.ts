"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth";

export interface ShareRow {
  id: string;
  token: string;
  url: string;
  includeNotes: boolean;
  createdAt: string;
  planVersion: number;
}

async function origin() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
}

export async function listShares(rawPlanId: unknown): Promise<ShareRow[]> {
  const planId = z.uuid().parse(rawPlanId);
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("plan_shares")
    .select("id, token, include_notes, created_at, plan_version")
    .eq("plan_id", planId)
    .is("revoked_at", null)
    .order("created_at", { ascending: false });
  if (error) throw error;
  const base = await origin();
  return (data ?? []).map((r) => ({ id: r.id, token: r.token, url: `${base}/share/plan/${r.token}`, includeNotes: r.include_notes, createdAt: r.created_at, planVersion: r.plan_version }));
}

export async function createShare(rawPlanId: unknown, rawIncludeNotes: unknown): Promise<{ ok: true; share: ShareRow } | { ok: false; message: string }> {
  const planId = z.uuid().safeParse(rawPlanId);
  const includeNotes = z.boolean().safeParse(rawIncludeNotes);
  if (!planId.success || !includeNotes.success) return { ok: false, message: "Ungültige Anfrage." };
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("create_plan_share", { p_plan_id: planId.data, p_include_notes: includeNotes.data });
  if (error) {
    if (error.message.includes("too_many_shares")) return { ok: false, message: "Du hast bereits 20 aktive Freigaben. Widerrufe zuerst eine ältere." };
    console.error("create_plan_share", error.message);
    return { ok: false, message: "Freigabe konnte nicht erstellt werden." };
  }
  const list = await listShares(planId.data);
  const share = list.find((s) => s.token === data);
  return share ? { ok: true, share } : { ok: false, message: "Freigabe konnte nicht erstellt werden." };
}

export async function revokeShare(rawId: unknown): Promise<{ ok: boolean }> {
  const id = z.uuid().safeParse(rawId);
  if (!id.success) return { ok: false };
  const { supabase, userId } = await requireUser();
  const { error } = await supabase.from("plan_shares").update({ revoked_at: new Date().toISOString() }).eq("id", id.data).eq("user_id", userId);
  return { ok: !error };
}

export async function activatePlan(rawPlanId: unknown): Promise<{ ok: boolean; message?: string }> {
  const planId = z.uuid().safeParse(rawPlanId);
  if (!planId.success) return { ok: false };
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("activate_training_plan", { p_plan_id: planId.data });
  if (error) return { ok: false, message: "Plan konnte nicht aktiviert werden." };
  revalidatePath("/training");
  revalidatePath("/training/plans");
  revalidatePath("/today");
  return { ok: true };
}
