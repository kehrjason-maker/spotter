import "server-only";
import { redirect } from "next/navigation";
import { cacheLife } from "next/cache";
import { TAB_CACHE } from "@/lib/tab-cache";
import { requireUserInPrivateCache } from "@/server/auth";
import { getProfile } from "@/server/queries";
import { mealScanAvailability } from "@/server/meal-scan/service";

/**
 * Sitzungsdaten der Ernährungs-Unterseiten. Hängt nicht von der URL ab und liegt im privaten Cache:
 * Damit gehört er zur vorgeladenen App Shell, die Unterseiten öffnen sofort (auch kurz offline).
 * Tag, Mahlzeit und Erfassungsart liest der Browser aus der URL (parseFocusParams).
 */
export async function focusSession(withPhoto = false) {
  "use cache: private";
  cacheLife(TAB_CACHE);
  const { supabase, userId } = await requireUserInPrivateCache();
  const profile = await getProfile(supabase, userId);
  if (!profile?.onboarding_completed_at) redirect("/onboarding");
  const photo = withPhoto ? await mealScanAvailability(supabase, userId).catch(() => null) : null;
  return {
    timezone: profile.timezone as string,
    photo: photo ? { available: photo.available, locked: photo.locked, reason: photo.reason } : null,
  };
}
