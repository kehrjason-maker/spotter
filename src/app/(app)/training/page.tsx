import { History, Search } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageHeader, PageSkeleton } from "@/components/layout/page";
import { Card, SectionTitle } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { MUSCLE_LABELS_DE, type Muscle } from "@/lib/domain/muscles";
import { SPLIT_LABELS_DE, type SplitType } from "@/lib/domain/training/types";
import { WEEKDAY_LONG_DE, formatNumberDe, weekStart } from "@/lib/dates";
import { cn } from "@/lib/cn";
import { requireUser } from "@/server/auth";
import { early } from "@/server/parallel";
import { exerciseLookup, getCustomExercises } from "@/server/custom-exercises";
import { getActivePlan, getProfile, getWeek } from "@/server/queries";
import { doneByDay as doneByDayOf, flexibleDays, moveTargets, nextFlexibleDay, nextSlot, weekProgress, weekSchedule, type WeekSlot } from "@/lib/domain/training/week";
import { DaySchedule } from "@/components/training/day-schedule";
import { buildPlanTemplates, freeTemplate, getFatigueAssessment, getOpenSessions, getTrainingContext } from "@/server/workout-queries";
import { ActiveWorkoutBanner, StartWorkoutButton } from "@/components/workout/start-button";
import { statusLabel, statusTone } from "@/components/workout/status-label";
import type { WorkoutStatus } from "@/lib/domain/workout/status";
import type { WorkoutTemplate } from "@/lib/domain/workout/session";
import { todayInZone } from "@/lib/dates";
import { PendingShareBanner, SavedPlans } from "@/components/import/plan-library";
import { SharePlanButton } from "@/components/import/share-plan";
import { recommendationHeadline } from "@/lib/domain/progression/display";
import { loadModeOf } from "@/lib/domain/exercises/load-mode";

export const metadata = { title: "Training" };

async function TrainingContent({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { supabase, userId } = await requireUser();
  // Alles außer der Woche ist datumsunabhängig und startet parallel zum Profil (Zeitzone).
  const customP = early(getCustomExercises(supabase, userId));
  const profileP = early(getProfile(supabase, userId));
  const planP = early(getActivePlan(supabase, userId));
  const contextP = early(getTrainingContext(supabase, userId));
  const openP = early(getOpenSessions(supabase, userId));
  const fatigueP = early(getFatigueAssessment(supabase, userId));
  // Vorlagen brauchen nur Plan, Kontext und das Datum, nicht die übrigen Abfragen.
  const templatesP = early(
    Promise.all([planP, contextP, profileP]).then(([plan, context, profile]) =>
      plan && profile ? buildPlanTemplates(supabase, userId, plan.version.training_days, plan.version.id, todayInZone(profile.timezone), context) : new Map<string, WorkoutTemplate>(),
    ),
  );
  const profile = await profileP;
  if (!profile?.onboarding_completed_at) redirect("/onboarding");
  const today = todayInZone(profile.timezone);
  const monday = weekStart(today);
  const [plan, open, { sessions: weekSessions, overrides, lastPlanDayId }, context, fatigue, templates] = await Promise.all([
    planP,
    openP,
    getWeek(supabase, userId, monday),
    contextP,
    fatigueP,
    templatesP,
  ]);
  const days = plan?.version.training_days ?? [];
  // Wochenfortschritt aus der zentralen Wochenlogik (gleiche Zahlen wie auf „Heute“).
  const doneByDay = doneByDayOf(weekSessions);
  const slots = weekSchedule(days, overrides, monday);
  const slotByDay = new Map<string, WeekSlot>(slots.map((s) => [s.dayId, s]));
  const flexIds = flexibleDays(days).map((d) => d.id);
  const progress = weekProgress(slots, weekSessions, flexIds);
  const next = nextSlot(slots, doneByDay, today);
  const nextDay = next ? (days.find((d) => d.id === next.dayId) ?? null) : null;
  // Rein flexible Pläne: nächste Einheit der Rotation (gleiche Logik wie auf „Heute“).
  const flexNextId = !slots.length ? nextFlexibleDay(flexIds, lastPlanDayId, doneByDay) : null;
  const flexNext = flexNextId ? (days.find((d) => d.id === flexNextId) ?? null) : null;
  const priorities = new Set(
    (plan?.version.training_days ?? []).flatMap((d) => d.planned_exercises.filter((e) => e.is_priority).map((e) => e.target_muscle)),
  );

  const lookup = exerciseLookup(await customP);
  return (
    <>
      {sp.updated === "1" ? <Notice tone="success" className="mb-4">Dein Plan wurde mit den neuen Angaben erstellt. Frühere Pläne bleiben in der Historie erhalten.</Notice> : null}
      <PendingShareBanner />
      {sp.updated === "manual" ? <Notice tone="success" className="mb-4">Dein eigener Plan ist jetzt aktiv. Frühere Pläne bleiben in der Historie erhalten.</Notice> : null}
      <div className="mb-4">
        <ActiveWorkoutBanner open={open} compact />
      </div>
      {!plan ? (
        <Card>
          <p className="text-[15px]">Du hast noch keinen aktiven Trainingsplan.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <ButtonLink href="/onboarding?edit=1">Plan erstellen</ButtonLink>
            <ButtonLink href="/training/import" variant="secondary">
              Plan aus anderer App importieren
            </ButtonLink>
          </div>
        </Card>
      ) : (
        <div className="space-y-4">
          {fatigue.recommendDeload ? (
            <Card aria-label="Entlastungswoche empfehlenswert">
              <SectionTitle>Entlastungswoche empfehlenswert</SectionTitle>
              <p className="text-sm">{fatigue.reason}</p>
              <p className="mt-2 text-[13px] text-muted">
                So geht’s: diese Woche dieselben Übungen mit etwa der halben Satzzahl, etwas leichter und mit mehr Wiederholungen in Reserve. Danach wie gewohnt weiter. Grundlage sind deine geschätzten Maximalwerte der letzten Einheiten und dein Check-in, kein fester Kalender.
              </p>
            </Card>
          ) : null}

          {slots.length ? (
            <Card>
              <div className="flex items-baseline justify-between gap-3">
                <SectionTitle>Diese Woche</SectionTitle>
                <span className="text-sm text-muted tabular">
                  {progress.completed} von {progress.planned} vollständig
                  {progress.skipped ? ` · ${progress.skipped} übersprungen` : ""}
                  {progress.extra ? ` · ${progress.extra} zusätzlich` : ""}
                </span>
              </div>
              <ol className="mt-1 flex gap-1.5" aria-label="Geplante Trainingstage dieser Woche">
                {slots.map((slot) => {
                  const d = days.find((x) => x.id === slot.dayId)!;
                  const s = doneByDay.get(d.id);
                  const label = s
                    ? statusLabel({ ...s, status: s.status as WorkoutStatus })
                    : slot.state === "skipped"
                      ? "Übersprungen"
                      : slot.date === today
                        ? "Heute"
                        : slot.date < today
                          ? "Offen"
                          : slot.state === "moved"
                            ? "Verschoben"
                            : "Geplant";
                  return (
                    <li key={d.id} className="min-w-0 flex-1">
                      <a href={`#${d.id}`} className={cn("block rounded-lg bg-surface-2 px-1.5 py-2 text-center", slot.state === "skipped" && !s && "opacity-60")}>
                        <span className="block text-[12px] text-muted">{WEEKDAY_LONG_DE[slot.weekday].slice(0, 2)}</span>
                        <span className="block truncate text-[13px] font-medium">{d.name}</span>
                        <span className={cn("mt-1 block rounded px-1 text-[12px]", s ? statusTone(s.status) : slot.date === today && slot.state !== "skipped" ? "text-primary" : "text-muted")}>{label}</span>
                      </a>
                    </li>
                  );
                })}
              </ol>
              {nextDay && templates.get(nextDay.id) ? (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-[15px]">
                    Nächste Einheit: <strong>{nextDay.name}</strong>
                    <span className="text-muted"> · {next!.date === today ? "heute" : next!.date < today ? `nachholen (war ${WEEKDAY_LONG_DE[next!.weekday]})` : WEEKDAY_LONG_DE[next!.weekday]}</span>
                  </p>
                  <StartWorkoutButton template={templates.get(nextDay.id)!} label={`${nextDay.name} starten`} hideWhenOtherActive />
                </div>
              ) : null}
            </Card>
          ) : null}


          {flexNext ? (
            <Card>
              <div className="flex items-baseline justify-between gap-3">
                <SectionTitle>Diese Woche</SectionTitle>
                <span className="text-sm text-muted tabular">
                  {progress.completed} von {progress.planned} vollständig
                  {progress.extra ? ` · ${progress.extra} zusätzlich` : ""}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-[15px]">
                  Nächste Einheit: <strong>{flexNext.name}</strong>
                  <span className="text-muted"> · flexibel{doneByDay.has(flexNext.id) ? ", diese Woche schon erledigt" : ""}</span>
                </p>
                {templates.get(flexNext.id) ? <StartWorkoutButton template={templates.get(flexNext.id)!} label={`${flexNext.name} starten`} hideWhenOtherActive /> : null}
              </div>
            </Card>
          ) : null}

          {plan.version.training_days.map((day) => {
            const minutes = estimateMinutes(day.planned_exercises);
            const workingSets = day.planned_exercises.reduce((n, e) => n + e.sets, 0);
            const names = day.planned_exercises.map((e) => lookup(e.exercise_id)?.nameDe ?? e.exercise_id);
            const done = doneByDay.get(day.id);
            const slot = slotByDay.get(day.id);
            return (
              <Card key={day.id} id={day.id} className="scroll-mt-4">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="text-lg font-semibold">{day.name}</h3>
                  <span className="text-sm text-muted">
                    {slot?.state === "moved" ? `diese Woche ${WEEKDAY_LONG_DE[slot.weekday]} (statt ${WEEKDAY_LONG_DE[day.weekday as number]})` : slot?.state === "skipped" ? "diese Woche übersprungen" : day.weekday !== null ? WEEKDAY_LONG_DE[day.weekday] : "Flexibel"}
                    {minutes ? ` · ca. ${minutes} min` : ""}
                  </span>
                </div>
                <p className="text-[13px] text-muted">
                  {day.planned_exercises.length} Übungen · {workingSets} Arbeitssätze
                </p>
                <p className="mb-1 line-clamp-2 text-[13px] text-text/80">{names.join(" · ")}</p>
                {done ? (
                  <Link href={`/training/history/${done.id}`} className={cn("mb-3 inline-block rounded-md px-2 py-0.5 text-xs font-medium", statusTone(done.status))}>
                    Diese Woche: {statusLabel({ ...done, status: done.status as WorkoutStatus })} →
                  </Link>
                ) : null}
                {/* Tage kompakt: Details (Sätze, Pausen, Empfehlungen) erst auf Wunsch. */}
                <details className="group">
                  <summary className="-mx-2 flex h-10 cursor-pointer list-none items-center rounded-lg px-2 text-sm font-medium text-primary hover:bg-surface-2 [&::-webkit-details-marker]:hidden">
                    <span className="group-open:hidden">Details anzeigen</span>
                    <span className="hidden group-open:inline">Details ausblenden</span>
                  </summary>
                <ol className="divide-y divide-border">
                  {day.planned_exercises.map((pe) => {
                    const ex = lookup(pe.exercise_id);
                    const tpl = templates.get(day.id)?.exercises.find((t) => t.plannedExerciseId === pe.id);
                    const head = recommendationHeadline(tpl?.recommendation, loadModeOf(pe.exercise_id));
                    return (
                      <li key={pe.id}>
                        <Link href={`/training/exercises/${pe.exercise_id}`} className="flex items-center gap-3 py-2.5">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[15px] font-medium">
                              {ex?.nameDe ?? pe.exercise_id}
                              {pe.is_priority ? <span className="ml-2 rounded bg-primary-soft px-1.5 py-0.5 align-middle text-[12px] font-semibold text-primary">Priorität</span> : null}
                            </p>
                            <p className="text-[13px] text-muted tabular">
                              {pe.sets} × {pe.rep_min}–{pe.rep_max} · RIR {formatNumberDe(Number(pe.target_rir ?? 2))} · {pe.rest_seconds >= 120 ? `${Math.round(pe.rest_seconds / 60 * 10) / 10} min` : `${pe.rest_seconds} s`} Pause
                              {pe.warmup_sets ? ` · ${pe.warmup_sets} Aufwärmsätze` : ""}
                            </p>
                            {head ? (
                              <p className={cn("text-[13px] tabular", head.arrow === "up" ? "text-primary" : head.arrow === "down" ? "text-warning" : "text-text")} title={tpl?.recommendation?.reason}>
                                <span aria-hidden>{head.arrow === "up" ? "↑ " : head.arrow === "down" ? "↓ " : "→ "}</span>
                                Nächstes Mal: {head.text} <span className="text-muted">· {head.label}</span>
                              </p>
                            ) : null}
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ol>
                </details>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {/* Hauptaktion ist die nächste Einheit oben; einzelne Tage starten zurückhaltend. */}
                  {templates.get(day.id) ? <StartWorkoutButton template={templates.get(day.id)!} label={`${day.name} starten`} variant="secondary" size="sm" /> : null}
                  {slot && !done && day.weekday !== null ? (
                    <DaySchedule
                      dayId={day.id}
                      dayName={day.name}
                      state={slot.state}
                      plannedWeekday={day.weekday}
                      targets={moveTargets(slot, monday, today).map((date) => ({ date, weekday: (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${monday}T00:00:00Z`)) / 86400000 }))}
                    />
                  ) : null}
                </div>
              </Card>
            );
          })}

          <Card>
            <p className="text-sm text-muted">{SPLIT_LABELS_DE[plan.version.split as SplitType] ?? plan.version.split}</p>
            <h2 className="text-xl font-semibold">{plan.name}</h2>
            {/* Begründung und Hinweise eingeklappt: wichtig, aber nicht bei jedem Besuch */}
            <details className="group mt-2">
              <summary className="cursor-pointer list-none text-sm font-medium text-primary [&::-webkit-details-marker]:hidden">
                Warum dieser Plan?
                {plan.version.issues.some((i) => i.severity === "warning") ? <span className="text-muted"> · {plan.version.issues.filter((i) => i.severity === "warning").length} Hinweis(e)</span> : null}
              </summary>
              <ul className="mt-3 space-y-2 text-[14px] text-muted">
                {plan.version.rationale.map((r) => (
                  <li key={r} className="flex gap-2">
                    <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-muted" aria-hidden />
                    <span>{r}</span>
                  </li>
                ))}
              </ul>
              {plan.version.issues.filter((i) => i.severity === "warning").length ? (
                <div className="mt-3 space-y-2">
                  {plan.version.issues
                    .filter((i) => i.severity === "warning")
                    .map((i) => (
                      <Notice key={i.code + i.message} tone="warning">
                        {i.message}
                      </Notice>
                    ))}
                </div>
              ) : null}
            </details>
            {plan.version.volume?.length ? (
              <details className="group mt-1">
                <summary className="cursor-pointer list-none text-sm font-medium text-primary [&::-webkit-details-marker]:hidden">Wochenvolumen je Muskel</summary>
                <p className="mb-4 mt-2 text-[13px] text-muted">Effektive Arbeitssätze: direkte Sätze zählen voll, Sätze mit indirekter Beteiligung halb.</p>
              <ul className="space-y-2.5">
                {[...plan.version.volume]
                  .filter((v) => v.targetSets > 0 || v.effectiveSets > 0)
                  .sort((a, b) => Number(priorities.has(b.muscle)) - Number(priorities.has(a.muscle)) || b.effectiveSets - a.effectiveSets)
                  .map((v) => (
                    <li key={v.muscle} className="grid grid-cols-[8.5rem_1fr_3rem] items-center gap-3 text-sm">
                      <span className={cn("truncate", priorities.has(v.muscle) && "font-semibold")}>{MUSCLE_LABELS_DE[v.muscle as Muscle] ?? v.muscle}</span>
                      <span className="h-2 overflow-hidden rounded-full bg-surface-2">
                        <span className={cn("block h-full rounded-full", priorities.has(v.muscle) ? "bg-primary" : "bg-muted/60")} style={{ width: `${Math.min(100, (v.effectiveSets / 22) * 100)}%` }} />
                      </span>
                      <span className="text-right tabular text-muted">{formatNumberDe(v.effectiveSets, Number.isInteger(v.effectiveSets) ? 0 : 1)}</span>
                    </li>
                  ))}
              </ul>
              </details>
            ) : null}
            <div className="mt-4 flex flex-wrap gap-2">
              <ButtonLink href="/training/builder?from=active" variant="secondary" size="sm">
                Plan anpassen
              </ButtonLink>
              <ButtonLink href="/onboarding?edit=1" variant="secondary" size="sm">
                Neu erstellen
              </ButtonLink>
            </div>
            <details className="group mt-3">
              <summary className="cursor-pointer list-none text-sm text-muted hover:text-text [&::-webkit-details-marker]:hidden">Weitere Optionen: importieren, teilen, eigener Plan</summary>
              <div className="mt-3 flex flex-wrap gap-2">
                <ButtonLink href="/training/import" variant="secondary" size="sm">
                  Plan importieren
                </ButtonLink>
                <SharePlanButton planId={plan.id} planName={plan.name} />
                <ButtonLink href="/training/builder" variant="secondary" size="sm">
                  Eigenen Plan erstellen
                </ButtonLink>
              </div>
            </details>
          </Card>

          <div className="flex flex-col items-center gap-1 pt-2 text-center">
            <StartWorkoutButton template={freeTemplate(today, context)} label="Freies Training starten" spontaneous variant="secondary" />
            <p className="text-[13px] text-muted">Ohne Plan, Übungen frei wählen. Zählt als spontanes Training.</p>
          </div>
        </div>
      )}
      <div className="mt-4">
        <SavedPlans supabase={supabase} userId={userId} />
      </div>
    </>
  );
}

function estimateMinutes(list: { sets: number; rest_seconds: number; warmup_sets: number }[]): number {
  if (!list.length) return 0;
  const m = list.reduce((s, e) => s + e.warmup_sets * 1.25 + e.sets * 0.75 + Math.max(0, e.sets - 1) * (e.rest_seconds / 60) + 1.25, 5);
  return Math.round(m / 5) * 5;
}

export default function TrainingPage({ searchParams }: PageProps<"/training">) {
  return (
    <>
      <PageHeader
        title="Training"
        action={
          <>
          <Link href="/training/history" aria-label="Trainingsverlauf" className="grid h-10 w-10 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-text">
            <History className="h-5 w-5" />
          </Link>
          <Link href="/training/exercises" aria-label="Übungen durchsuchen" className="grid h-10 w-10 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-text">
            <Search className="h-5 w-5" />
          </Link>
          </>
        }
      />
      <Suspense fallback={<PageSkeleton withTitle={false} />}>
        <TrainingContent searchParams={searchParams} />
      </Suspense>
    </>
  );
}
