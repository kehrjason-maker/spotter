import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient as createAdminSupabase } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { publicEnv } from "@/lib/env";
import { serverEnv } from "@/lib/server-env";

/** Supabase-Client im Kontext des angemeldeten Nutzers (RLS greift). */
export async function createClient() {
  const env = publicEnv();
  // Nutzerdaten sind immer request-spezifisch: nie (runtime-)prerendern.
  // Der Auth-Client liest intern Date.now(), was beim Prefetch sonst einen Fehler erzeugt.
  await connection();
  const cookieStore = await cookies();
  return createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        try {
          for (const { name, value, options } of toSet) cookieStore.set(name, value, options);
        } catch {
          // In Server Components nicht setzbar – der Proxy aktualisiert die Sitzung.
        }
      },
    },
  });
}

/**
 * Admin-Client (umgeht RLS). Nur für eng begrenzte Serveraufgaben wie
 * Kontolöschung verwenden – niemals mit Nutzereingaben ungeprüft kombinieren.
 */
export function createAdminClient() {
  const key = serverEnv().SUPABASE_SECRET_KEY;
  if (!key) throw new Error("SUPABASE_SECRET_KEY fehlt");
  return createAdminSupabase(publicEnv().NEXT_PUBLIC_SUPABASE_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
