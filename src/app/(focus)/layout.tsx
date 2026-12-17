import { WorkoutSyncer } from "@/components/workout/sync-indicator";
import { ActiveDay } from "@/components/telemetry/telemetry";

/**
 * Unterseiten ohne Tab-Leiste (Ernährung 2.0: Erfassen, Mahlzeit, Tagesanalyse). Eigene Kopfzeile
 * mit Zurück, Aktionen unten in Daumenreichweite. `--nav-h` = Höhe der unteren Leiste, damit Hinweise
 * (z. B. „Rückgängig“) darüber erscheinen.
 */
export default function FocusLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="min-h-dvh [--nav-h:76px]">
      <main className="mx-auto max-w-2xl px-4 md:px-8">{children}</main>
      <WorkoutSyncer />
      <ActiveDay />
    </div>
  );
}
