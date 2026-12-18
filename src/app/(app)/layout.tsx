import { Settings } from "lucide-react";
import Link from "next/link";
import { Wordmark } from "@/components/brand/logo";
import { Suspense } from "react";
import { AppNav, NavBody } from "@/components/layout/app-nav";
import { WorkoutSyncer } from "@/components/workout/sync-indicator";
import { ActiveDay } from "@/components/telemetry/telemetry";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="min-h-dvh md:pl-60">
      {/* AppNav liest usePathname() → eigene Suspense-Grenze, damit statische Seiten prerendern können */}
      <Suspense fallback={<NavBody pathname={null} />}>
        <AppNav />
      </Suspense>
      <main className="pt-safe mx-auto max-w-2xl px-4 pb-[calc(var(--nav-h)+env(safe-area-inset-bottom)+24px)] md:px-8 md:pb-12">
        <header className="-mx-4 flex items-center justify-between border-b border-border px-4 py-2 md:mx-0 md:px-0">
          <Link href="/training" className="flex items-center"><Wordmark className="text-[22px]" /></Link>
          <Link href="/profile" aria-label="Profil und Einstellungen" className="grid size-11 place-items-center rounded-xl bg-surface hover:bg-surface-2">
            <Settings size={20} />
          </Link>
        </header>
        {children}
      </main>
      <WorkoutSyncer />
      <ActiveDay />
    </div>
  );
}
