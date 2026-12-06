import { ArrowLeft, Trophy } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/layout/page";
import { Card, SectionTitle } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { statusLabel, statusTone } from "@/components/workout/status-label";
import { SessionActions } from "@/components/workout/session-actions";
import type { StoredSession } from "@/lib/domain/workout/session";
import { cn } from "@/lib/cn";
import { formatDecimalDe, formatNumberDe } from "@/lib/dates";
import { getExercise } from "@/lib/domain/exercises/catalog";
import { requireUser } from "@/server/auth";
import { getSessionDetail } from "@/server/workout-queries";

export const metadata = { title: "Training" };

const RECORD_LABEL: Record<string, string> = {
  weight: "Höchstes Gewicht",
  e1rm: "Geschätztes 1RM",
  reps_at_weight: "Meiste Wiederholungen bei diesem Gewicht",
};

const dateFmt = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
const kg = (v: number | null) => (v === null ? "Körpergewicht" : `${formatDecimalDe(v)} kg`);

async function SessionContent({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase, userId } = await requireUser();
  const s = await getSessionDetail(supabase, userId, id);
  if (!s) notFound();

  let workingSets = 0;
  let volume = 0;
  for (const e of s.exercises)
    for (const x of e.sets)
      if (x.set_type !== "warmup" && x.completed_at && (x.reps ?? 0) > 0) {
        workingSets++;
        if (x.weight_kg) volume += x.weight_kg * (x.reps ?? 0);
      }
  const stored: StoredSession | null =
    s.finalized_at && s.started_at && s.finished_at
      ? {
          id: s.id,
          name: s.name,
          planVersionId: s.plan_version_id,
          trainingDayId: s.training_day_id,
          isSpontaneous: s.is_spontaneous,
          scheduledDate: s.scheduled_date,
          startedAt: s.started_at,
          finishedAt: s.finished_at,
          abortedByUser: s.aborted_by_user,
          notes: s.notes,
          exercises: s.exercises.map((e) => ({
            id: e.id,
            exerciseId: e.exercise_id,
            plannedExerciseId: e.planned_exercise_id,
            plan: e.plan_snapshot,
            skipped: e.skipped,
            notes: e.notes,
            sets: e.sets.map((x) => ({
              id: x.id,
              type: x.set_type as "warmup" | "working" | "drop",
              weightKg: x.weight_kg,
              reps: x.reps,
              rir: x.rir,
              completedAt: x.completed_at,
            })),
          })),
        }
      : null;
  const minutes = s.started_at && s.finished_at ? Math.round((Date.parse(s.finished_at) - Date.parse(s.started_at)) / 60000) : null;

  return (
    <>
      <div>
        <p className="text-sm text-muted">{s.started_at ? dateFmt.format(new Date(s.started_at)) : ""}</p>
        <h1 className="text-[26px] font-semibold tracking-tight">{s.name}</h1>
        <span className={cn("mt-1 inline-block rounded-md px-2 py-0.5 text-xs font-medium", statusTone(s.status))}>{statusLabel(s)}</span>
      </div>
      {sp.done === "1" ? <Notice tone="success">Training gespeichert und ausgewertet.</Notice> : null}
      {sp.edited === "1" ? <Notice tone="success">Korrektur gespeichert und neu ausgewertet.</Notice> : null}
      {!s.finalized_at ? <Notice tone="warning">Dieses Training ist noch nicht abgeschlossen oder wird gerade übertragen.</Notice> : null}

      <dl className="grid grid-cols-3 gap-2 text-center">
        <Stat label="Arbeitssätze" value={String(workingSets)} />
        <Stat label="Volumen" value={`${formatNumberDe(Math.round(volume))} kg`} />
        <Stat label="Dauer" value={minutes !== null ? `${minutes} min` : "–"} />
      </dl>
      {!s.is_spontaneous && s.completion_ratio !== null ? (
        <p className="text-sm text-muted">{formatNumberDe(s.completion_ratio * 100)} % der geplanten Arbeitssätze erledigt (ab 90 % gilt ein Training als vollständig).</p>
      ) : null}

      {s.records.length ? (
        <Card>
          <SectionTitle>Neue Rekorde</SectionTitle>
          <ul className="space-y-2">
            {s.records.map((r, i) => (
              <li key={i} className="flex items-start gap-3">
                <Trophy className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
                <div>
                  <p className="text-[15px] font-medium">{getExercise(r.exercise_id)?.nameDe ?? r.exercise_id}</p>
                  <p className="text-sm text-muted">
                    {RECORD_LABEL[r.record_type]}:{" "}
                    {r.record_type === "reps_at_weight" ? `${r.reps} × ${kg(r.weight_kg)}` : `${formatNumberDe(r.value, 1)} kg`}
                    {r.record_type === "e1rm" ? ` (aus ${kg(r.weight_kg)} × ${r.reps}, Epley-Schätzung)` : ""}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {s.recommendations.length ? (
        <Card>
          <SectionTitle>Für das nächste Mal</SectionTitle>
          <ul className="space-y-3">
            {s.recommendations.map((r, i) => (
              <li key={i}>
                <p className="text-[15px] font-medium">
                  {getExercise(r.exercise_id)?.nameDe ?? r.exercise_id}
                  {r.targets[0] ? (
                    <span className="ml-2 text-sm font-normal text-muted tabular">
                      {r.targets[0].weightKg !== null ? `${formatDecimalDe(r.targets[0].weightKg)} kg × ` : ""}
                      {r.targets.map((t) => t.reps).join("/")}
                    </span>
                  ) : null}
                </p>
                <p className="text-sm text-muted">{r.reason}</p>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted">Wird beim nächsten Training vorbelegt. Du kannst jederzeit andere Werte eintragen.</p>
        </Card>
      ) : null}

      <Card>
        <SectionTitle>Übungen</SectionTitle>
        <ol className="space-y-4">
          {s.exercises.map((e) => {
            const done = e.sets.filter((x) => x.completed_at && (x.reps ?? 0) > 0);
            return (
              <li key={e.id}>
                <Link href={`/training/exercises/${e.exercise_id}`} className="text-[15px] font-medium hover:underline">
                  {getExercise(e.exercise_id)?.nameDe ?? e.exercise_id}
                </Link>
                {e.skipped && !done.length ? <p className="text-sm text-muted">Übersprungen</p> : null}
                {done.length ? (
                  <ul className="mt-1 flex flex-wrap gap-1.5 text-sm tabular">
                    {done.map((x) => (
                      <li key={x.id} className={cn("rounded-md bg-surface-2 px-2 py-0.5", x.set_type === "warmup" && "text-muted")}>
                        {x.set_type === "warmup" ? "A: " : ""}
                        {x.weight_kg ? `${formatDecimalDe(x.weight_kg)} × ${x.reps}` : `${x.reps} Wdh.`}
                        {x.rir !== null ? ` @${formatNumberDe(x.rir, 1)}` : ""}
                      </li>
                    ))}
                  </ul>
                ) : !e.skipped ? (
                  <p className="text-sm text-muted">Keine Sätze erledigt</p>
                ) : null}
              </li>
            );
          })}
        </ol>
      </Card>
      {s.notes ? (
        <Card>
          <SectionTitle>Notiz</SectionTitle>
          <p className="whitespace-pre-wrap text-[15px]">{s.notes}</p>
        </Card>
      ) : null}
      {stored ? <SessionActions session={stored} /> : null}
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-card bg-surface p-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="text-lg font-semibold tabular">{value}</dd>
    </div>
  );
}

export default function SessionPage({ params, searchParams }: PageProps<"/training/history/[id]">) {
  return (
    <div className="space-y-4 pt-4">
      <Link href="/training/history" className="inline-flex items-center gap-1 text-sm text-muted hover:text-text">
        <ArrowLeft className="h-4 w-4" /> Verlauf
      </Link>
      <Suspense fallback={<PageSkeleton />}>
        <SessionContent params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
