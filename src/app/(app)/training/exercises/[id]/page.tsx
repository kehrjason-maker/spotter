import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/layout/page";
import { ExerciseHistory } from "@/components/workout/exercise-history";
import { Card, SectionTitle } from "@/components/ui/card";
import { EXERCISES, getExercise } from "@/lib/domain/exercises/catalog";
import { EQUIPMENT_LABELS_DE, JOINT_LABELS_DE } from "@/lib/domain/exercises/types";
import { MUSCLE_LABELS_DE } from "@/lib/domain/muscles";

export function generateStaticParams() {
  return EXERCISES.map((e) => ({ id: e.id }));
}

export async function generateMetadata({ params }: PageProps<"/training/exercises/[id]">) {
  const { id } = await params;
  return { title: getExercise(id)?.nameDe ?? "Übung" };
}

const DIFFICULTY = { 1: "Einsteigerfreundlich", 2: "Mittel", 3: "Anspruchsvoll" } as const;

// Bekannte Übungen werden vorab gerendert; die Suspense-Grenze deckt die generische Fallback-Shell ab.
export default function ExercisePage({ params }: PageProps<"/training/exercises/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ExerciseContent params={params} />
    </Suspense>
  );
}

async function ExerciseContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ex = getExercise(id);
  if (!ex) notFound();
  return (
    <div className="space-y-4 pt-4">
      <Link href="/training/exercises" className="inline-flex items-center gap-1 text-sm text-muted hover:text-text">
        <ArrowLeft className="h-4 w-4" /> Übungen
      </Link>
      <div>
        <h1 className="text-[26px] font-semibold tracking-tight">{ex.nameDe}</h1>
        <p className="text-sm text-muted">{ex.nameEn}</p>
      </div>
      <Card>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <div>
            <dt className="text-muted">Primär</dt>
            <dd className="font-medium">{ex.primary.map((m) => MUSCLE_LABELS_DE[m]).join(", ") || "–"}</dd>
          </div>
          <div>
            <dt className="text-muted">Sekundär</dt>
            <dd className="font-medium">{ex.secondary.map((m) => MUSCLE_LABELS_DE[m]).join(", ") || "–"}</dd>
          </div>
          <div>
            <dt className="text-muted">Equipment</dt>
            <dd className="font-medium">{ex.equipment.map((e) => EQUIPMENT_LABELS_DE[e]).join(", ")}</dd>
          </div>
          <div>
            <dt className="text-muted">Schwierigkeit</dt>
            <dd className="font-medium">{DIFFICULTY[ex.difficulty]}</dd>
          </div>
        </dl>
      </Card>
      <Suspense fallback={<div className="h-24 animate-pulse rounded-card bg-surface" aria-hidden />}>
        <ExerciseHistory exerciseId={ex.id} />
      </Suspense>
      <Card>
        <SectionTitle>Ausführung</SectionTitle>
        <p className="text-[15px] leading-relaxed">{ex.instructionsDe}</p>
      </Card>
      {ex.commonMistakesDe.length ? (
        <Card>
          <SectionTitle>Häufige Fehler</SectionTitle>
          <ul className="space-y-1.5 text-[15px]">
            {ex.commonMistakesDe.map((m) => (
              <li key={m} className="flex gap-2">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-danger" aria-hidden />
                {m}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {ex.jointStress.length ? (
        <p className="px-1 text-[13px] text-muted">Belastet besonders: {ex.jointStress.map((j) => JOINT_LABELS_DE[j]).join(", ")}</p>
      ) : null}
      {ex.alternatives.length ? (
        <Card>
          <SectionTitle>Alternativen</SectionTitle>
          <ul className="divide-y divide-border">
            {ex.alternatives.map((a) => (
              <li key={a}>
                <Link href={`/training/exercises/${a}`} className="block py-2.5 text-[15px] hover:text-primary">
                  {getExercise(a)?.nameDe ?? a}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
