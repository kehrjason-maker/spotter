import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ConsentRow } from "@/lib/domain/consent/newsletter";

/** Jüngste Newsletter-Einwilligung der Person (oder null, wenn nie gewählt). */
export async function getNewsletterConsent(db: SupabaseClient, userId: string): Promise<ConsentRow | null> {
  const { data } = await db
    .from("consents")
    .select("granted, version, created_at")
    .eq("user_id", userId)
    .eq("consent_type", "newsletter")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ?? null;
}
