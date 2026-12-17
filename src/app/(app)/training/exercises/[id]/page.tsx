import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/layout/page";
import { ExerciseHistory } from "@/components/workout/exercise-history";
import { Card, SectionTitle } from "@/components/ui/card";
import { rankAlternatives } from "@/lib/domain/exercises/alternatives";
import { EXERCISES, getExercise } from "@/lib/domain/exercises/catalog";
import { isCustomId } from "@/lib/domain/exercises/custom";
import { instructionsEn } from "@/lib/domain/exercises/library-instructions";
import { CustomExerciseActions } from "@/components/training/custom-exercise-actions";
import { requireUser } from "@/server/auth";
import { getCustomExercises } from "@/server/custom-exercises";
import { EQUIPMENT_LABELS_DE, JOINT_LABELS_DE } from "@/lib/domain/exercises/types";
import { MUSCLE_LABELS_DE } from "@/lib/domain/muscles";
import { ExerciseImageLarge, ExerciseThumb } from "@/components/training/exercise-thumb";
import { exerciseImage } from "@/lib/domain/exercises/images";
import { exerciseFigure } from "@/lib/domain/exercises/figure";

// Nur der gepflegte Kernkatalog wird vorab gerendert; Bibliotheksübungen entstehen bei Bedarf.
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
  let ex = getExercise(id);
  if (!ex && isCustomId(id)) {
    const { supabase, userId } = await requireUser();
    ex = (await getCustomExercises(supabase, userId)).find((e) => e.id === id);
  }
  if (!ex) notFound();
  const custom = ex.source === "custom";
  const original = ex.instructionsDe || custom ? null : instructionsEn(ex.id);
  const alternatives = ex.alternatives.length ? ex.alternatives : rankAlternatives(ex.id, null, 5).map((a) => a.exercise.id);
  return (
    <div className="space-y-4 pt-4">
      <Link href="/training/exercises" className="inline-flex items-center gap-1 text-sm text-muted hover:text-text">
        <ArrowLeft className="h-4 w-4" /> Übungen
      </Link>
      {exerciseImage(ex) ? (
        <>
          <div className="min-w-0">
            <h1 className="text-[26px] font-semibold tracking-tight">{ex.nameDe}</h1>
            <p className="text-sm text-muted">{ex.nameEn}</p>
          </div>
          <ExerciseImageLarge exercise={ex} />
        </>
      ) : (
        <div className="flex items-center gap-4">
          <figure className="shrink-0">
            <ExerciseThumb exercise={ex} size="lg" />
            <figcaption className="sr-only">
              {exerciseFigure(ex).placeholder ? "Symbolbild nach Muskelgruppe" : "Symbolbild des Bewegungsmusters"}
            </figcaption>
          </figure>
          <div className="min-w-0">
            <h1 className="text-[26px] font-semibold tracking-tight">{ex.nameDe}</h1>
            <p className="text-sm text-muted">{custom ? (ex.archived ? "Eigene Übung · archiviert" : "Eigene Übung") : ex.nameEn}</p>
            <p className="mt-1 text-[12px] text-muted">
              {exerciseFigure(ex).placeholder ? "Symbolbild: hell = trainierte Muskelgruppen" : "Symbolbild der Bewegung, hell = Hauptmuskeln"}
            </p>
          </div>
        </div>
      )}
      {custom ? <CustomExerciseActions exercise={ex} /> : null}
      <Card>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <div>
            <dt className="text-muted">Primär</dt>
            <dd className="font-medium">{ex.primary.map((m) => MUSCLE_LABELS_DE[m]).join(", ") || (custom ? "unbekannt – bitte ergänzen" : "–")}</dd>
          </div>
          <div>
            <dt className="text-muted">Sekundär</dt>
            <dd className="font-medium">{ex.secondary.map((m) => MUSCLE_LABELS_DE[m]).join(", ") || "–"}</dd>
          </div>
          <div>
            <dt className="text-muted">Equipment</dt>
            <dd className="font-medium">{ex.equipment.map((e) => EQUIPMENT_LABELS_DE[e]).join(", ") || "unbekannt"}</dd>
          </div>
          {custom ? null : (
            <div>
              <dt className="text-muted">Schwierigkeit</dt>
              <dd className="font-medium">{DIFFICULTY[ex.difficulty]}</dd>
            </div>
          )}
        </dl>
      </Card>
      <Suspense fallback={<div className="h-24 animate-pulse rounded-card bg-surface" aria-hidden />}>
        <ExerciseHistory exerciseId={ex.id} />
      </Suspense>
      {ex.instructionsDe ? (
        <Card>
          <SectionTitle>{custom ? "Notiz" : "Ausführung"}</SectionTitle>
          <p className="text-[15px] leading-relaxed">{ex.instructionsDe}</p>
        </Card>
      ) : original?.length ? (
        <Card>
          <SectionTitle>Ausführung (englisches Original)</SectionTitle>
          <p className="mb-2 text-[13px] text-muted">Eine geprüfte deutsche Anleitung gibt es für diese Übung noch nicht.</p>
          <ol lang="en" className="list-decimal space-y-1.5 pl-5 text-[15px] leading-relaxed">
            {original.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
          <p className="mt-3 text-[12px] text-muted">Quelle: Free Exercise DB (gemeinfrei, The Unlicense)</p>
        </Card>
      ) : null}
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
      {alternatives.length ? (
        <Card>
          <SectionTitle>{ex.alternatives.length ? "Alternativen" : "Ähnliche Übungen"}</SectionTitle>
          <ul className="divide-y divide-border">
            {alternatives.map((a) => (
              <li key={a}>
                <Link href={`/training/exercises/${a}`} className="flex items-center gap-3 py-2 text-[15px] hover:text-primary">
                  <ExerciseThumb exercise={getExercise(a)} size="xs" />
                  <span className="min-w-0 flex-1">{getExercise(a)?.nameDe ?? a}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
