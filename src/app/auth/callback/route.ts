import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

const ALLOWED_NEXT = ["/onboarding", "/update-password", "/training"];

/** Tauscht den Code aus E-Mail-Links (Bestätigung, Passwort-Reset) gegen eine Sitzung. */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  // „/today“ aus älteren E-Mail-Links: Startseite ist jetzt „Training“.
  const nextParam = searchParams.get("next") ?? "/training";
  const next = ALLOWED_NEXT.includes(nextParam) ? nextParam : "/training";
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${next}`);
    // Link in einem anderen Browser geöffnet (z. B. Mail-App öffnet Safari, registriert wurde in der Homescreen-App):
    // Supabase hat die Adresse dann bereits bestätigt, nur die Sitzung kann hier nicht entstehen.
    if (isVerifierMissing(error)) {
      return NextResponse.redirect(`${origin}/login?error=${next === "/update-password" ? "reset-device" : "confirmed"}`);
    }
  }
  return NextResponse.redirect(`${origin}/login?error=link`);
}

function isVerifierMissing(error: { name?: string; code?: string; message?: string }): boolean {
  return error.name === "AuthPKCECodeVerifierMissingError" || error.code === "pkce_code_verifier_not_found" || /code verifier/i.test(error.message ?? "");
}
