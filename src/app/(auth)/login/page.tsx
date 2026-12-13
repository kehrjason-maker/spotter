import Link from "next/link";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/forms";

export const metadata = { title: "Anmelden" };

async function LoginWithParams({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams;
  return <LoginForm linkError={sp.error === "link" || sp.error === "confirmed" || sp.error === "reset-device" ? sp.error : undefined} />;
}

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <AuthShell
      title="Willkommen zurück"
      footer={
        <>
          Noch kein Konto?{" "}
          <Link href="/signup" className="font-medium text-text">
            Registrieren
          </Link>
        </>
      }
    >
      <Suspense fallback={<LoginForm />}>
        <LoginWithParams searchParams={searchParams as Promise<{ error?: string }>} />
      </Suspense>
    </AuthShell>
  );
}
