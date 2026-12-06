"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center px-6 text-center">
      <h1 className="text-xl font-semibold">Etwas ist schiefgelaufen</h1>
      <p className="mt-2 text-sm text-muted">Deine gespeicherten Daten sind nicht betroffen. Bitte versuche es erneut.</p>
      <Button className="mt-6" onClick={reset}>
        Erneut versuchen
      </Button>
    </main>
  );
}
