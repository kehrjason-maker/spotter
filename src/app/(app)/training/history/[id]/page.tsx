import { ArrowLeft, Trophy } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/layout/page";
import { Card, SectionTitle } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { statusLabel, statusTone } from "@/components/workout/status-label";
import { SessionActions } from "@/components/workout/session-actions";
import { Checkin } from "@/components/workout/checkin";
import { AdoptChanges } from "@/components/workout/adopt-changes";
import { getAdoptContext } from "@/server/plan-adopt";
import { activeMinutes, type StoredSession } from "@/lib/domain/workout/session";
import { cn } from "@/lib/cn";
import { formatDecimalDe, formatNumberDe } from "@/lib/dates";
import { describeSet } from "@/lib/domain/workout/sets";
import { requireUser } from "@/server/auth";
import { exerciseLookup, getCustomExercises } from "@/server/custom-exercises";
import { getPreviousComparableId, getSessionDetail, getTrainingContext, repeatTemplate, toStoredSession, type SessionDetail } from "@/server/workout-queries";
import { StartWorkoutButton } from "@/components/workout/start-button";
import { getProfile } from "@/server/queries";
import { todayInZone } from "@/lib/dates";
import { compareSessions, sessionFigures, type SessionFigures } from "@/lib/domain/workout/summary";
import { MUSCLE_LABELS_DE } from "@/lib/domain/muscles";
import { buildShareCard } from "@/lib/domain/workout/share-card";
import { ShareWorkoutButton } from "@/components/workout/share-workout";
import { ExerciseThumb } from "@/components/training/exercise-thumb";

export const metadata = { title: "Training" };

const RECORD_LABEL: Record<string, string> = {
  weight: "Höchstes Gewicht",
  e1rm: "Geschätztes 1RM",
  reps_at_weight: "Meiste Wiederholungen bei diesem Gewicht",
};

const kg = (v: number | null) => (v === null ? "Körpergewicht" : `${formatDecimalDe(v)} kg`);

async function SessionContent({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase, userId } = await requireUser();
  const customP = getCustomExercises(supabase, userId);
  const s = await getSessionDetail(supabase, userId, id);
  if (!s) notFound();

  const figures = figuresOf(s);
  const { workingSets, volumeKg: volume } = figures;
  const prevId = s.finalized_at ? await getPreviousComparableId(supabase, userId, s) : null;
  const prev = prevId ? await getSessionDetail(supabase, userId, prevId) : null;
  const comparison = prev ? compareSessions(figures, figuresOf(prev)) : null;
  const stored: StoredSession | null =
    s.finalized_at && s.started_at && s.finished_at ? { ...toStoredSession(s), startedAt: s.started_at, finishedAt: s.finished_at } : null;
  const adopt = await getAdoptContext(supabase, userId, s);
  const minutes = s.started_at && s.finished_at ? activeMinutes({ startedAt: s.started_at, finishedAt: s.finished_at, pausedSeconds: s.paused_seconds }) : null;

  const lookup = exerciseLookup(await customP);
  const [profile, context] = await Promise.all([getProfile(supabase, userId), s.finalized_at ? getTrainingContext(supabase, userId) : null]);
  // Zeiten in der Zeitzone des Nutzers (der Server läuft in UTC).
  const timeZone = profile?.timezone ?? "Europe/Berlin";
  const dateFmt = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone });
  const shortDate = new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "numeric", month: "short", timeZone });
  const shareCard = s.finalized_at
    ? buildShareCard({
        name: s.name,
        startedAt: s.started_at,
        minutes,
        figures,
        records: s.records.length,
        timeZone: profile?.timezone ?? "Europe/Berlin",
        describe: (id) => ({ name: lookup(id)?.nameDe ?? id, mode: lookup(id)?.loadMode ?? "load" }),
      })
    : null;
  const repeat = s.finalized_at ? await repeatTemplate(supabase, userId, s, todayInZone(profile?.timezone ?? "Europe/Berlin"), context) : null;
  return (
    <>
      <div>
        <p className="text-sm text-muted">{s.started_at ? dateFmt.format(new Date(s.started_at)) : ""}</p>
        <h1 className="text-[26px] font-semibold tracking-tight">{s.name}</h1>
        <span className={cn("mt-1 inline-block rounded-md px-2 py-0.5 text-xs font-medium", statusTone(s.status))}>{statusLabel(s)}</span>
      </div>
      {sp.done === "1" ? <Notice tone="success">Training gespeichert und ausgewertet.</Notice> : null}
      {sp.edited === "1" ? <Notice tone="success">Korrektur gespeichert und neu ausgewertet.</Notice> : null}
      {sp.adopted === "1" ? <Notice tone="success">Dein Plan wurde aktualisiert. Ab dem nächsten Training gilt die neue Version.</Notice> : null}
      {!s.finalized_at ? <Notice tone="warning">Dieses Training ist noch nicht abgeschlossen oder wird gerade übertragen.</Notice> : null}

      <dl className="grid grid-cols-3 gap-2 text-center">
        <Stat label="Arbeitssätze" value={String(workingSets)} />
        <Stat label="Volumen" value={`${formatNumberDe(Math.round(volume))} kg`} />
        <Stat label="Dauer" value={minutes !== null ? `${minutes} min` : "–"} />
      </dl>
      {!s.is_spontaneous && s.completion_ratio !== null ? (
        <p className="text-sm text-muted">{formatNumberDe(s.completion_ratio * 100)} % der geplanten Arbeitssätze erledigt (ab 90 % gilt ein Training als vollständig).</p>
      ) : null}
      {shareCard && figures.workingSets > 0 ? <ShareWorkoutButton card={shareCard} /> : null}

      {adopt?.changes.length ? (
        <AdoptChanges sessionId={s.id} dayName={adopt.day.name} planVersion={adopt.plan.version.version} changes={adopt.changes} />
      ) : null}
      {/* Ergebnis zuerst: Rekorde und Empfehlungen, danach Vergleich, Check-in und Details. */}
      {s.records.length ? (
        <Card>
          <SectionTitle>Neue Rekorde</SectionTitle>
          <ul className="space-y-2">
            {s.records.map((r, i) => (
              <li key={i} className="flex items-start gap-3">
                <Trophy className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
                <div>
                  <p className="text-[15px] font-medium">{lookup(r.exercise_id)?.nameDe ?? r.exercise_id}</p>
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
                  {lookup(r.exercise_id)?.nameDe ?? r.exercise_id}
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

      {prev && comparison ? (
        <Card>
          <SectionTitle>Im Vergleich zum letzten Mal</SectionTitle>
          <p className="text-sm text-muted">
            {prev.name}, {prev.started_at ? shortDate.format(new Date(prev.started_at)) : ""} ·{" "}
            <Link href={`/training/history/${prev.id}`} className="underline">
              ansehen
            </Link>
          </p>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-center">
            <Stat label="Arbeitssätze" value={signed(comparison.setsDelta)} />
            <Stat label="Volumen" value={`${signed(Math.round(comparison.volumeDeltaKg))} kg`} />
          </dl>
          {comparison.exercises.length ? (
            <ul className="mt-3 space-y-1.5 text-[15px]">
              {comparison.exercises.map((c) => (
                <li key={c.exerciseId} className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate">{lookup(c.exerciseId)?.nameDe ?? c.exerciseId}</span>
                  <span className={cn("shrink-0 text-sm tabular", c.trend === "up" ? "text-primary" : c.trend === "down" ? "text-warning" : "text-muted")}>
                    {c.trend === "up" ? "↑" : c.trend === "down" ? "↓" : "="}{" "}
                    {c.metric === "e1rm"
                      ? `1RM ca. ${formatNumberDe(c.previous, 1)} → ${formatNumberDe(c.current, 1)} kg`
                      : c.metric === "assist"
                        ? `Unterstützung ${formatNumberDe(c.previous, 1)} → ${formatNumberDe(c.current, 1)} kg`
                        : c.metric === "duration"
                          ? `${c.previous} → ${c.current} s gehalten`
                          : `${c.previous} → ${c.current} Wdh. gesamt`}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-muted">Keine gemeinsamen Übungen mit erledigten Sätzen.</p>
          )}
          <p className="mt-2 text-xs text-muted">1RM geschätzt nach Epley aus dem besten Satz. Unterschiede unter 1 % gelten als gleich.</p>
        </Card>
      ) : null}

      {s.finalized_at && s.finished_at ? (
        <Checkin sessionId={s.id} value={{ effort: s.checkin_effort, energy: s.checkin_energy, discomfort: s.checkin_discomfort }} />
      ) : null}

      {figures.muscles.length ? (
        <Card>
          <SectionTitle>Trainierte Muskelgruppen</SectionTitle>
          <ul className="flex flex-wrap gap-1.5 text-sm">
            {figures.muscles.map((m) => (
              <li key={m.muscle} className="rounded-md bg-surface-2 px-2 py-0.5">
                {MUSCLE_LABELS_DE[m.muscle]} <span className="text-muted tabular">· {m.sets} {m.sets === 1 ? "Satz" : "Sätze"}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted">Erledigte Arbeitssätze je Hauptmuskel der Übung.</p>
        </Card>
      ) : null}

      <Card>
        <SectionTitle>Übungen</SectionTitle>
        <ol className="space-y-4">
          {s.exercises.map((e) => {
            const mode = (lookup(e.exercise_id)?.loadMode ?? "load");
            const done = e.sets.filter((x) => x.completed_at && ((x.reps ?? 0) > 0 || (x.duration_seconds ?? 0) > 0));
            return (
              <li key={e.id}>
                <Link href={`/training/exercises/${e.exercise_id}`} className="flex items-center gap-2.5 text-[15px] font-medium hover:underline">
                  <ExerciseThumb exercise={lookup(e.exercise_id)} size="xs" />
                  <span className="min-w-0">{lookup(e.exercise_id)?.nameDe ?? e.exercise_id}</span>
                </Link>
                {e.skipped && !done.length ? <p className="text-sm text-muted">Übersprungen</p> : null}
                {done.length ? (
                  <ul className="mt-1 flex flex-wrap gap-1.5 text-sm tabular">
                    {done.map((x) => (
                      <li key={x.id} className={cn("rounded-md bg-surface-2 px-2 py-0.5", x.set_type === "warmup" && "text-muted")}>
                        {x.set_type === "warmup" ? "A: " : x.set_type === "drop" ? "D: " : ""}
                        {describeSet({ weightKg: x.weight_kg, reps: x.reps, durationSeconds: x.duration_seconds }, mode)}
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
      {repeat ? (
        <div className="space-y-1">
          <StartWorkoutButton template={repeat} label="Diese Einheit wiederholen" spontaneous variant="secondary" />
          <p className="text-[13px] text-muted">Gleiche Übungen und Reihenfolge, vorbelegt mit deiner letzten Leistung. Dein Plan bleibt unverändert.</p>
        </div>
      ) : null}
      {stored ? <SessionActions session={stored} /> : null}
    </>
  );
}

const signed = (n: number) => (n > 0 ? `+${formatNumberDe(n)}` : n < 0 ? `−${formatNumberDe(-n)}` : "±0");

function figuresOf(s: SessionDetail): SessionFigures {
  return sessionFigures(
    s.exercises.map((e) => ({
      exerciseId: e.exercise_id,
      sets: e.sets.map((x) => ({ type: x.set_type, weightKg: x.weight_kg, reps: x.reps, rir: x.rir, durationSeconds: x.duration_seconds, completedAt: x.completed_at })),
    })),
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
