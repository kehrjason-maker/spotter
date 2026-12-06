import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { SignupForm } from "@/components/auth/forms";

export const metadata = { title: "Registrieren" };

export default function SignupPage() {
  return (
    <AuthShell
      title="Konto erstellen"
      subtitle="In wenigen Minuten zu deinem persönlichen Trainings- und Ernährungsplan."
      footer={
        <>
          Schon registriert?{" "}
          <Link href="/login" className="font-medium text-text">
            Anmelden
          </Link>
        </>
      }
    >
      <SignupForm />
    </AuthShell>
  );
}
