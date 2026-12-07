import "server-only";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { FEATURES, type Feature } from "@/config/entitlements";
import { serverEnv } from "@/lib/server-env";

export interface Entitlement {
  plan: "free" | "pro";
  source: "beta" | "subscription";
  endsAt: string | null;
}

/** Ermittelt den aktuellen Plan (serverseitig, nie dem Client vertrauen). */
async function getEntitlementUncached(db: SupabaseClient, userId: string): Promise<Entitlement> {
  const { data } = await db
    .from("subscriptions")
    .select("plan, ends_at")
    .eq("user_id", userId)
    .eq("plan", "pro")
    .lte("starts_at", new Date().toISOString())
    .or(`ends_at.is.null,ends_at.gt.${new Date().toISOString()}`)
    .order("ends_at", { ascending: false, nullsFirst: true })
    .limit(1)
    .maybeSingle();
  if (data) return { plan: "pro", source: "subscription", endsAt: data.ends_at };
  if (serverEnv().BETA_UNLOCK_ALL === "true") return { plan: "pro", source: "beta", endsAt: null };
  return { plan: "free", source: "subscription", endsAt: null };
}

export function hasFeature(e: Entitlement, f: Feature): boolean {
  return FEATURES[f] === "free" || e.plan === "pro";
}

/** Je Anfrage nur einmal geladen (mehrere Komponenten derselben Seite teilen das Ergebnis). */
export const getEntitlement = cache(getEntitlementUncached);
