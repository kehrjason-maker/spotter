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
        {children}
      </main>
      <WorkoutSyncer />
      <ActiveDay />
    </div>
  );
}
