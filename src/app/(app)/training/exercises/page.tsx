import { PageHeader } from "@/components/layout/page";
import { ExerciseLibrary } from "@/components/training/exercise-library";

export const metadata = { title: "Übungen" };

export default function ExercisesPage() {
  return (
    <>
      <PageHeader title="Übungen" />
      <ExerciseLibrary />
    </>
  );
}
