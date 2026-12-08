"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { reportClientError } from "@/lib/telemetry/client";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  // Technische Details gehen bereinigt an das Monitoring, nie in die Oberfläche.
  useEffect(() => reportClientError("render_error", error, { digest: error.digest }), [error]);
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center px-6 text-center">
      <h1 className="text-xl font-semibold">Etwas ist schiefgelaufen</h1>
      <p className="mt-2 text-sm text-muted">Deine gespeicherten Daten sind nicht betroffen. Bitte versuche es erneut.</p>
      <Button className="mt-6" onClick={reset}>
        Erneut versuchen
      </Button>
      <Link href="/profile/feedback?category=bug" className="mt-4 text-sm text-muted underline underline-offset-4">
        Problem melden
      </Link>
    </main>
  );
}
