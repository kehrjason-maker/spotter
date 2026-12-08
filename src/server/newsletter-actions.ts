"use server";

import { z } from "zod";
import { NEWSLETTER_CONSENT_VERSION, newsletterState } from "@/lib/domain/consent/newsletter";
import { currentUser } from "@/server/auth";
import { getNewsletterConsent } from "@/server/newsletter";

/** Newsletter im Profil an- oder abmelden. Jede Änderung ist eine neue Zeile (Nachweis mit Zeitpunkt und Textversion). */
export async function setNewsletterConsent(input: { granted: boolean }): Promise<{ ok: boolean; subscribed: boolean; since: string | null }> {
  const parsed = z.object({ granted: z.boolean() }).safeParse(input);
  const user = await currentUser();
  if (!parsed.success || !user) return { ok: false, subscribed: false, since: null };
  const { error } = await user.supabase
    .from("consents")
    .insert({ user_id: user.userId, consent_type: "newsletter", version: NEWSLETTER_CONSENT_VERSION, granted: parsed.data.granted });
  if (error) {
    console.error("setNewsletterConsent", error.message);
    const state = newsletterState(await getNewsletterConsent(user.supabase, user.userId));
    return { ok: false, subscribed: state.subscribed, since: state.since };
  }
  const state = newsletterState(await getNewsletterConsent(user.supabase, user.userId));
  return { ok: true, subscribed: state.subscribed, since: state.since };
}
