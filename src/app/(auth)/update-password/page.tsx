import { AuthShell } from "@/components/auth/auth-shell";
import { UpdatePasswordForm } from "@/components/auth/forms";

export const metadata = { title: "Neues Passwort" };

export default function UpdatePasswordPage() {
  return (
    <AuthShell title="Neues Passwort festlegen">
      <UpdatePasswordForm />
    </AuthShell>
  );
}
