import Link from "next/link";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { SignupForm } from "@/components/auth/forms";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Registrieren" };

/** Geschlossene Beta: Codefeld nur zeigen, wenn die Registrierung einen Einladungscode verlangt (beta_settings). */
async function Form() {
  const supabase = await createClient();
  const { data } = await supabase.rpc("beta_invite_status", { p_code: "" });
  return <SignupForm inviteRequired={data !== "open"} />;
}

export default function SignupPage() {
  return (
    <AuthShell
      title="Konto erstellen"
      subtitle="In wenigen Minuten zu deinem Trainingsplan oder direkt ins erste Training."
      footer={
        <>
          Schon registriert?{" "}
          <Link href="/login" className="font-medium text-text">
            Anmelden
          </Link>
        </>
      }
    >
      <Suspense fallback={<div role="status" className="min-h-80 space-y-5 text-sm text-muted">
        Registrierung wird geladen …
        {[1, 2, 3].map(i => <div key={i} aria-hidden className="h-12 rounded-xl bg-surface-2 motion-safe:animate-pulse" />)}
      </div>}>
        <Form />
      </Suspense>
    </AuthShell>
  );
}
