import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/** Liefert den angemeldeten Nutzer (JWT serverseitig verifiziert) oder leitet zur Startseite um. */
export async function requireUser() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (error || !userId) redirect("/welcome");
  return { supabase, userId, email: (data?.claims?.email as string | undefined) ?? null };
}

/** Wie requireUser, aber ohne Umleitung (für Hintergrund-Aufrufe wie die Workout-Synchronisation). */
export async function currentUser() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (error || !userId) return null;
  return { supabase, userId };
}
