"use server";

import { currentUser } from "@/server/auth";

/** Aktiven Tag merken (product_events „app_open“, höchstens einmal je Tag, Migration 0020). */
export async function markAppOpen(): Promise<void> {
  const user = await currentUser();
  if (!user) return;
  await user.supabase.rpc("mark_app_open");
}
