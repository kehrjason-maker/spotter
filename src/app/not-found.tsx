import { ButtonLink } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center px-6 text-center">
      <h1 className="text-xl font-semibold">Seite nicht gefunden</h1>
      <p className="mt-2 text-sm text-muted">Diese Seite gibt es nicht (mehr).</p>
      <ButtonLink href="/training" className="mt-6">Zur Startseite</ButtonLink>
    </main>
  );
}
