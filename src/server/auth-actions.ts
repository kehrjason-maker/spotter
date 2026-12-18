"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { NEWSLETTER_CONSENT_VERSION, optedIn } from "@/lib/domain/consent/newsletter";
import { inviteStatusMessage, normalizeInviteCode } from "@/lib/domain/beta/invite";
import { reportServerError } from "@/server/telemetry";

/** `email` wird bei Fehlern zurückgegeben, damit React 19 das Feld nach dem Formular-Reset wieder befüllt (Passwörter nie). */
export type FormState = { error?: string; message?: string; fieldErrors?: Record<string, string>; email?: string; newsletter?: boolean; inviteCode?: string } | null;

const emailOf = (form: FormData) => String(form.get("email") ?? "").slice(0, 320);

const credentials = z.object({
  email: z.email("Bitte gib eine gültige E-Mail-Adresse an."),
  password: z.string().min(8, "Das Passwort muss mindestens 8 Zeichen haben.").max(72),
});

async function siteUrl() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL;
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
}

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const parsed = credentials.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0].message, email: emailOf(form) };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    if (error.code === "email_not_confirmed") return { error: "Bitte bestätige zuerst deine E-Mail-Adresse.", email: emailOf(form) };
    return { error: "E-Mail oder Passwort ist falsch.", email: emailOf(form) };
  }
  // Zwischengespeicherte Tabs im Browser verwerfen (Kontowechsel ohne Neuladen), siehe TAB_CACHE.
  revalidatePath("/", "layout");
  redirect("/training");
}

const signUpSchema = credentials.extend({
  acceptTerms: z.literal("on", { error: "Bitte akzeptiere Nutzungsbedingungen und Datenschutzhinweise." }),
  inviteCode: z.string().max(80).transform(normalizeInviteCode),
});

export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  const parsed = signUpSchema.safeParse({
    email: form.get("email"),
    password: form.get("password"),
    acceptTerms: form.get("acceptTerms"),
    inviteCode: String(form.get("inviteCode") ?? ""),
  });
  const keep = { email: emailOf(form), newsletter: optedIn(form.get("newsletter")), inviteCode: String(form.get("inviteCode") ?? "").slice(0, 40) };
  if (!parsed.success) return { error: parsed.error.issues[0].message, ...keep };
  const newsletter = keep.newsletter;
  const supabase = await createClient();
  // Geschlossene Beta: Code vorab prüfen, damit Tester eine verständliche Meldung bekommen.
  // Die verbindliche Prüfung macht die Datenbank bei der Registrierung (Trigger handle_new_user, Migration 0020).
  const { data: inviteStatus, error: inviteError } = await supabase.rpc("beta_invite_status", { p_code: parsed.data.inviteCode });
  if (inviteError) {
    await reportServerError("signup", "beta_invite_status", inviteError.message);
    return { error: "Registrierung gerade nicht möglich. Bitte versuche es in ein paar Minuten erneut.", ...keep };
  }
  const inviteMessage = inviteStatusMessage(inviteStatus as string, parsed.data.inviteCode);
  if (inviteMessage) return { error: inviteMessage, fieldErrors: { inviteCode: inviteMessage }, ...keep };
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      emailRedirectTo: `${await siteUrl()}/auth/callback?next=/onboarding`,
      // Newsletter: freiwillig, getrennt von den Bedingungen. Der Trigger handle_new_user speichert die Einwilligung (Migration 0019).
      data: {
        accepted_terms_version: "2026-12-draft",
        ...(parsed.data.inviteCode ? { beta_invite_code: parsed.data.inviteCode } : {}),
        ...(newsletter ? { newsletter_opt_in: true, newsletter_consent_version: NEWSLETTER_CONSENT_VERSION } : {}),
      },
    },
  });
  if (error) {
    if (error.code === "weak_password") return { error: "Das Passwort ist zu schwach.", ...keep };
    // Zwischen Vorprüfung und Registrierung kann der letzte Platz vergeben worden sein (Datenbank lehnt ab).
    await reportServerError("signup", error.code ?? "signup_failed", error.message);
    return { error: "Registrierung fehlgeschlagen. Prüfe deinen Einladungscode oder versuche es erneut.", ...keep };
  }
  if (data.session) redirect("/onboarding");
  // Gleiche Antwort für neue und bestehende Adressen (keine Konto-Enumeration).
  return { message: "Fast geschafft: Wir haben dir eine E-Mail geschickt. Bestätige deine Adresse über den Link darin." };
}

export async function requestPasswordReset(_: FormState, form: FormData): Promise<FormState> {
  const parsed = credentials.pick({ email: true }).safeParse({ email: form.get("email") });
  if (!parsed.success) return { error: parsed.error.issues[0].message, email: emailOf(form) };
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${await siteUrl()}/auth/callback?next=/update-password`,
  });
  return { message: "Falls ein Konto mit dieser Adresse existiert, haben wir dir einen Link zum Zurücksetzen geschickt." };
}

export async function updatePassword(_: FormState, form: FormData): Promise<FormState> {
  const parsed = credentials.pick({ password: true }).safeParse({ password: form.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: "Das Passwort konnte nicht geändert werden. Fordere ggf. einen neuen Link an." };
  redirect("/training");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  // Zwischengespeicherte Tabs im Browser verwerfen, damit nach dem Abmelden nichts vom Konto stehen bleibt.
  revalidatePath("/", "layout");
  redirect("/welcome");
}
