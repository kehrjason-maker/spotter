import { LogoMark } from "@/components/brand/logo";

export const metadata = { title: "Offline" };

export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center px-6 text-center">
      <LogoMark className="h-12 w-12" />
      <h1 className="mt-5 text-xl font-semibold">Keine Verbindung</h1>
      <p className="mt-2 text-sm text-muted">Diese Seite braucht eine Internetverbindung. Sobald du wieder online bist, lädt Spotter automatisch neu.</p>
      <script dangerouslySetInnerHTML={{ __html: "addEventListener('online',()=>location.reload())" }} />
    </main>
  );
}
