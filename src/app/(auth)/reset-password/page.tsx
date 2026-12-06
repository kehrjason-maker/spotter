import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { ResetForm } from "@/components/auth/forms";

export const metadata = { title: "Passwort zurücksetzen" };

export default function ResetPage() {
  return (
    <AuthShell
      title="Passwort zurücksetzen"
      subtitle="Wir schicken dir einen Link, mit dem du ein neues Passwort festlegst."
      footer={<Link href="/login">Zurück zur Anmeldung</Link>}
    >
      <ResetForm />
    </AuthShell>
  );
}
