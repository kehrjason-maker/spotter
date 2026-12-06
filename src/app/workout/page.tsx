import { WorkoutScreen } from "@/components/workout/workout-screen";
import { WorkoutSyncer } from "@/components/workout/sync-indicator";

export const metadata = { title: "Training" };

/**
 * Laufendes Training. Die Seite selbst enthält keine Nutzerdaten (alles kommt aus dem
 * lokalen Speicher), damit der Service Worker sie für den Offline-Betrieb cachen darf.
 */
export default function WorkoutPage() {
  return (
    <main>
      <WorkoutScreen />
      <WorkoutSyncer />
    </main>
  );
}
