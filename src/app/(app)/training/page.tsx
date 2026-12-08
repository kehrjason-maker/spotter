import { ChevronDown, ChevronRight, History, Search } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageHeader, PageSkeleton } from "@/components/layout/page";
import { Card, SectionTitle } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { MUSCLE_LABELS_DE, type Muscle } from "@/lib/domain/muscles";
import { WEEKDAY_LONG_DE, formatNumberDe, weekStart } from "@/lib/dates";
import { cn } from "@/lib/cn";
import { requireUser } from "@/server/auth";
import { early } from "@/server/parallel";
import { exerciseLookup, getCustomExercises } from "@/server/custom-exercises";
import { countSavedPlans, getActivePlan, getProfile, getWeek, type ActivePlan } from "@/server/queries";
import { moveTargets, type WeekSlot } from "@/lib/domain/training/week";
import { trainingState } from "@/lib/domain/training/next";
import { daySummary, daySummaryText, type DaySummary } from "@/lib/domain/training/summary";
import { DaySchedule } from "@/components/training/day-schedule";
import { buildPlanTemplates, freeTemplate, getFatigueAssessment, getOpenSessions, getTrainingContext } from "@/server/workout-queries";
import { ActiveWorkoutBanner, StartWorkoutButton } from "@/components/workout/start-button";
import { statusLabel, statusTone } from "@/components/workout/status-label";
import type { WorkoutStatus } from "@/lib/domain/workout/status";
import type { WorkoutTemplate } from "@/lib/domain/workout/session";
import { todayInZone } from "@/lib/dates";
import { PendingShareBanner } from "@/components/import/plan-library";
import { PlanMenu } from "@/components/training/plan-actions";
import { PlanSummary, planCardData } from "@/components/training/plan-card";
import { explainPlan, NOTE_LABELS_DE } from "@/lib/domain/training/explain";
import type { Exercise } from "@/lib/domain/exercises/types";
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
  const savedCountP = early(countSavedPlans(supabase, userId));
  // Vorlagen brauchen nur Plan, Kontext und das Datum, nicht die übrigen Abfragen.
  const templatesP = early(
    Promise.all([planP, contextP, profileP]).then(([plan, context, profile]) =>
      plan && profile ? buildPlanTemplates(supabase, userId, plan.version.training_days, plan.version.id, todayInZone(profile.timezone), context) : new Map<string, WorkoutTemplate>(),
    ),
  );
  const profile = await profileP;
  if (!profile?.onboarding_completed_at) redirect("/onboarding");
  const tz = profile.timezone;
  const today = todayInZone(tz);
  const monday = weekStart(today);
  const [plan, open, { sessions: weekSessions, overrides, lastPlanDayId }, context, fatigue, templates, savedCount] = await Promise.all([
    planP,
    openP,
    getWeek(supabase, userId, monday, tz),
    contextP,
    fatigueP,
    templatesP,
    savedCountP,
  ]);
  const days = plan?.version.training_days ?? [];
  // Zentrale Trainingslogik: dieselbe Funktion wie auf „Heute“.
  const state = trainingState({ days, overrides, monday, today, sessions: weekSessions, lastTrainedDayId: lastPlanDayId, dateOf: (iso) => todayInZone(tz, new Date(iso)) });
  const slotByDay = new Map<string, WeekSlot>(state.slots.map((s) => [s.dayId, s]));
  const nextId = state.next.kind === "start" ? state.next.dayId : (state.next.upcoming?.dayId ?? null);
  const nextDay = nextId ? (days.find((d) => d.id === nextId) ?? null) : null;
  const priorities = new Set(days.flatMap((d) => d.planned_exercises.filter((e) => e.is_priority).map((e) => e.target_muscle)));

  const lookup = exerciseLookup(await customP);
  const summaries = new Map(days.map((d) => [d.id, daySummary(d.planned_exercises, lookup)]));
  const aborted = state.abortedToday;
  const nextWhen =
    state.next.kind === "start"
      ? state.next.reason === "today"
        ? "Heute geplant"
        : state.next.reason === "overdue"
          ? `Nachholen · war ${WEEKDAY_LONG_DE[state.next.slot!.weekday]}`
          : "Nächste Einheit"
      : state.next.upcoming?.slot
        ? `Nächster Termin · ${WEEKDAY_LONG_DE[state.next.upcoming.slot.weekday]}`
        : state.next.reason === "week_done"
          ? "Woche erledigt · zusätzlich möglich"
          : "Nächste Einheit";

  return (
    <>
      {sp.updated === "1" ? <Notice tone="success" className="mb-4">Dein Plan wurde mit den neuen Angaben erstellt. Frühere Pläne bleiben in der Historie erhalten.</Notice> : null}
      <PendingShareBanner />
      {sp.updated === "manual" ? <Notice tone="success" className="mb-4">Dein eigener Plan ist jetzt aktiv. Frühere Pläne bleiben in der Historie erhalten.</Notice> : null}
      {sp.updated === "version" ? <Notice tone="success" className="mb-4">Änderungen gespeichert. Sie gelten ab deinem nächsten Training, abgeschlossene Trainings bleiben unverändert.</Notice> : null}
      {sp.updated === "activated" ? <Notice tone="success" className="mb-4">Plan aktiviert. Abgeschlossene Trainings bleiben unverändert in deinem Verlauf.</Notice> : null}
      <div className="mb-4">
        <ActiveWorkoutBanner open={open} compact />
      </div>
      {!plan ? (
        <Card>
          <p className="text-[15px]">Du hast noch keinen aktiven Trainingsplan.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <ButtonLink href="/onboarding?edit=1">Trainingsplan erstellen</ButtonLink>
            <ButtonLink href="/training/import" variant="secondary">
              Plan importieren
            </ButtonLink>
            {savedCount ? (
              <ButtonLink href="/training/plans" variant="ghost">
                Gespeicherte Pläne ({savedCount})
              </ButtonLink>
            ) : null}
          </div>
          <div className="mt-4 border-t border-border pt-3">
            <StartWorkoutButton template={freeTemplate(today, context)} label="Freies Training starten" spontaneous variant="ghost" size="sm" plain />
          </div>
        </Card>
      ) : (
        <div className="space-y-6">
          {fatigue.recommendDeload ? (
            <Card aria-label="Entlastungswoche empfehlenswert">
              <SectionTitle>Entlastungswoche empfehlenswert</SectionTitle>
              <p className="text-sm">{fatigue.reason}</p>
              <p className="mt-2 text-[13px] text-muted">
                So geht’s: diese Woche dieselben Übungen mit etwa der halben Satzzahl, etwas leichter und mit mehr Wiederholungen in Reserve. Danach wie gewohnt weiter. Grundlage sind deine geschätzten Maximalwerte der letzten Einheiten und dein Check-in, kein fester Kalender.
              </p>
            </Card>
          ) : null}

          {/* Oben genau eine Startaktion: die nächste empfohlene Einheit (gleiche Logik wie „Heute“). */}
          <section aria-labelledby="next-unit">
            <p className="text-[13px] font-semibold uppercase tracking-wide text-muted">{nextWhen}</p>
            {nextDay ? (
              <>
                <h2 id="next-unit" className="mt-1 text-[28px] font-semibold leading-tight tracking-tight">
                  {nextDay.name}
                </h2>
                <p className="mt-1 text-[15px] text-muted tabular">{daySummaryText(summaries.get(nextDay.id)!)}</p>
              </>
            ) : (
              <h2 id="next-unit" className="mt-1 text-[28px] font-semibold leading-tight tracking-tight">
                Heute ist Ruhetag
              </h2>
            )}
            {aborted ? (
              <p className="mt-2 text-[15px] text-muted">
                {aborted.is_spontaneous ? "Dein freies Training" : aborted.name} von heute wurde abgebrochen und zählt nicht als erledigt.
              </p>
            ) : state.trainedToday ? (
              <p className="mt-2 text-[15px] text-muted">
                Heute erledigt: {state.trainedToday.name} ({statusLabel({ ...state.trainedToday, status: state.trainedToday.status as WorkoutStatus }).toLowerCase()}).
              </p>
            ) : null}
            <WeekStrip state={state} days={days} today={today} />
            {nextDay && templates.get(nextDay.id) ? (
              <div className="mt-5">
                <StartWorkoutButton
                  template={templates.get(nextDay.id)!}
                  label={state.next.kind === "start" ? (state.next.reason === "overdue" ? `${nextDay.name} nachholen` : `${nextDay.name} starten`) : `${nextDay.name} vorziehen`}
                  size="lg"
                  variant={state.next.kind === "start" ? "primary" : "secondary"}
                  hideWhenOtherActive
                />
              </div>
            ) : null}
          </section>

          {/* Alle Einheiten kompakt; Übungen, Start und Wochenanpassung erst beim Aufklappen. */}
          <section aria-labelledby="units">
            <SectionTitle>
              <span id="units">Einheiten</span>
            </SectionTitle>
            <ul id="units-list" className="divide-y divide-border overflow-hidden rounded-card bg-surface">
              {days.map((day) => {
                const sum = summaries.get(day.id)!;
                const result = state.resultByDay.get(day.id);
                const slot = slotByDay.get(day.id);
                const isNext = day.id === nextId;
                const when =
                  slot?.state === "moved"
                    ? `diese Woche ${WEEKDAY_LONG_DE[slot.weekday]}`
                    : slot?.state === "skipped" && !state.trainedByDay.has(day.id)
                      ? "diese Woche übersprungen"
                      : day.weekday !== null
                        ? WEEKDAY_LONG_DE[day.weekday]
                        : null;
                return (
                  <li key={day.id} id={day.id} className="scroll-mt-4">
                    <details className="group">
                      <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 px-4 py-3 hover:bg-surface-2/60 [&::-webkit-details-marker]:hidden">
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span className="truncate text-[16px] font-semibold">{day.name}</span>
                            {result ? (
                              <span className={cn("shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium", statusTone(result.status))}>
                                {statusLabel({ ...result, status: result.status as WorkoutStatus })}
                              </span>
                            ) : isNext && state.next.kind === "start" ? (
                              <span className="shrink-0 rounded bg-primary-soft px-1.5 py-0.5 text-[11px] font-medium text-primary">Als Nächstes</span>
                            ) : null}
                          </span>
                          <span className="block text-[13px] text-muted tabular">
                            {daySummaryText(sum)}
                            {when ? ` · ${when}` : ""}
                          </span>
                        </span>
                        <ChevronDown className="h-5 w-5 shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden />
                      </summary>
                      <div className="px-4 pb-4">
                        <ol className="divide-y divide-border">
                          {day.planned_exercises.map((pe) => {
                            const ex = lookup(pe.exercise_id);
                            const tpl = templates.get(day.id)?.exercises.find((t) => t.plannedExerciseId === pe.id);
                            const head = recommendationHeadline(tpl?.recommendation, loadModeOf(pe.exercise_id));
                            return (
                              <li key={pe.id}>
                                <Link href={`/training/exercises/${pe.exercise_id}`} className="block py-2.5">
                                  <p className="truncate text-[15px] font-medium">
                                    {ex?.nameDe ?? pe.exercise_id}
                                    {pe.is_priority ? <span className="ml-2 rounded bg-primary-soft px-1.5 py-0.5 align-middle text-[12px] font-semibold text-primary">Priorität</span> : null}
                                  </p>
                                  <p className="text-[13px] text-muted tabular">
                                    {pe.sets} × {pe.rep_min}–{pe.rep_max}
                                    {head ? (
                                      <span className={cn(head.arrow === "up" ? "text-primary" : head.arrow === "down" ? "text-warning" : "text-text")} title={tpl?.recommendation?.reason}>
                                        {" · "}
                                        <span aria-hidden>{head.arrow === "up" ? "↑ " : head.arrow === "down" ? "↓ " : "→ "}</span>
                                        {head.text}
                                      </span>
                                    ) : null}
                                  </p>
                                </Link>
                              </li>
                            );
                          })}
                        </ol>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          {result ? (
                            <ButtonLink href={`/training/history/${result.id}`} variant="ghost" size="sm">
                              Training ansehen
                            </ButtonLink>
                          ) : null}
                          {/* Bewusst eine andere Einheit wählen: Start nur hier, die empfohlene startet oben. */}
                          {!isNext && templates.get(day.id) ? <StartWorkoutButton template={templates.get(day.id)!} label={`${day.name} starten`} variant="secondary" size="sm" /> : null}
                          {slot && !state.trainedByDay.has(day.id) && day.weekday !== null ? (
                            <DaySchedule
                              dayId={day.id}
                              dayName={day.name}
                              state={slot.state}
                              plannedWeekday={day.weekday}
                              targets={moveTargets(slot, monday, today).map((date) => ({ date, weekday: (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${monday}T00:00:00Z`)) / 86400000 }))}
                            />
                          ) : null}
                        </div>
                      </div>
                    </details>
                  </li>
                );
              })}
            </ul>
            <div className="mt-3 flex justify-center">
              <StartWorkoutButton template={freeTemplate(today, context)} label="Freies Training starten" spontaneous variant="ghost" size="sm" plain hideWhenOtherActive />
            </div>
          </section>

          <ActivePlanSection plan={plan} priorities={priorities} summaries={[...summaries.values()]} lookup={lookup} timeZone={tz} savedCount={savedCount} />
        </div>
      )}
    </>
  );
}

function ActivePlanSection({
  plan,
  priorities,
  summaries,
  lookup,
  timeZone,
  savedCount,
}: {
  plan: ActivePlan;
  priorities: Set<string | null>;
  summaries: DaySummary[];
  lookup: (id: string) => Exercise | undefined;
  timeZone: string;
  savedCount: number;
}) {
  const data = planCardData(plan, lookup, timeZone);
  const explanation = explainPlan({
    source: plan.source,
    split: plan.version.split,
    generatorInput: plan.version.generator_input,
    rationale: plan.version.rationale,
    issues: plan.version.issues,
    dayMinutes: summaries.map((s) => s.minutes),
    hasPriorityExercises: plan.version.training_days.some((d) => d.planned_exercises.some((e) => e.is_priority)),
    frequencies: (plan.version.volume ?? []).filter((v) => v.directSets > 0).map((v) => v.frequency),
  });
  const plannedSets = summaries.reduce((n, s) => n + s.workingSets, 0);
  const volume = [...(plan.version.volume ?? [])]
    .filter((v) => v.targetSets > 0 || v.effectiveSets > 0)
    .sort((a, b) => Number(priorities.has(b.muscle)) - Number(priorities.has(a.muscle)) || b.effectiveSets - a.effectiveSets);
  return (
    <section aria-labelledby="active-plan" className="space-y-3">
      <SectionTitle action={<PlanMenu plan={{ id: plan.id, name: plan.name, isActive: true, archived: false }} withCreate />}>
        <span id="active-plan">Dein Plan</span>
      </SectionTitle>
      <div className="rounded-card bg-surface p-4">
        <Link href={`/training/plans/${plan.id}`} className="group -m-1 flex items-center gap-2 rounded-xl p-1 hover:bg-surface-2/60">
          <div className="min-w-0 flex-1">
            <PlanSummary plan={plan} data={data} />
          </div>
          <ChevronRight className="h-5 w-5 shrink-0 text-muted" aria-hidden />
        </Link>

        {/* Höchstens drei Kernaussagen; alles Weitere eingeklappt. */}
        <details className="group mt-3 border-t border-border pt-3">
          <summary className="flex h-10 cursor-pointer list-none items-center justify-between text-sm font-medium [&::-webkit-details-marker]:hidden">
            Warum dieser Plan?
            <ChevronDown className="h-4 w-4 text-muted transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <ul className="space-y-2 text-[14px]">
            {explanation.highlights.map((h) => (
              <li key={h} className="flex gap-2">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
                <span>{h}</span>
              </li>
            ))}
          </ul>
          {explanation.notes.length ? (
            <ul className="mt-3 space-y-1.5 text-[13px]">
              {explanation.notes.map((n) => (
                <li key={n.text} className="flex gap-2">
                  <span className={cn("shrink-0 font-medium", n.kind === "unmet" || n.kind === "warning" ? "text-warning" : "text-muted")}>{NOTE_LABELS_DE[n.kind]}:</span>
                  <span className="text-muted">{n.text}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {explanation.details.length ? (
            <details className="mt-2">
              <summary className="flex h-10 cursor-pointer list-none items-center text-[13px] text-muted hover:text-text [&::-webkit-details-marker]:hidden">Weitere Details</summary>
              <ul className="space-y-1.5 text-[13px] text-muted">
                {explanation.details.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </details>
          ) : null}
        </details>

        {volume.length ? (
          <details className="group border-t border-border pt-1">
            <summary className="flex h-10 cursor-pointer list-none items-center justify-between text-sm font-medium [&::-webkit-details-marker]:hidden">
              <span>
                Wochenvolumen <span className="font-normal text-muted tabular">· {plannedSets} geplante Arbeitssätze</span>
              </span>
              <ChevronDown className="h-4 w-4 text-muted transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <p className="mb-3 text-[13px] text-muted">
              Belastung je Muskel: Sätze als Hauptmuskel zählen voll, als Hilfsmuskel halb (übliche Näherung). Weil eine Übung mehrere Muskeln trainiert, ist die Summe größer als die {plannedSets} Arbeitssätze.
            </p>
            <ul className="space-y-2.5 pb-1">
              {volume.map((v) => {
                const indirect = Math.max(0, Math.round((v.effectiveSets - v.directSets) * 2 * 10) / 10);
                return (
                  <li key={v.muscle} className="grid grid-cols-[8.5rem_1fr_auto] items-center gap-3 text-sm">
                    <span className={cn("truncate", priorities.has(v.muscle) && "font-semibold")}>{MUSCLE_LABELS_DE[v.muscle as Muscle] ?? v.muscle}</span>
                    <span className="h-2 overflow-hidden rounded-full bg-surface-2">
                      <span className={cn("block h-full rounded-full", priorities.has(v.muscle) ? "bg-primary" : "bg-muted/60")} style={{ width: `${Math.min(100, (v.effectiveSets / 22) * 100)}%` }} />
                    </span>
                    <span className="text-right text-[13px] tabular text-muted">
                      <span className="text-text">{formatNumberDe(v.directSets)}</span>
                      {indirect ? ` +${formatNumberDe(indirect, Number.isInteger(indirect) ? 0 : 1)} ind.` : ""}
                    </span>
                  </li>
                );
              })}
            </ul>
          </details>
        ) : null}

        <div className="mt-3 flex flex-wrap gap-2 border-t border-border pt-3">
          <ButtonLink href={`/training/builder?plan=${plan.id}`} variant="secondary" size="sm">
            Plan bearbeiten
          </ButtonLink>
          <ButtonLink href="/training/plans" variant="ghost" size="sm">
            Meine Pläne{savedCount ? ` (${savedCount + 1})` : ""}
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}

/** Wochenleiste: feste Tage mit Status, flexible Pläne als Fortschritt. */
function WeekStrip({ state, days, today }: { state: ReturnType<typeof trainingState>; days: { id: string; name: string }[]; today: string }) {
  const p = state.progress;
  if (p.planned <= 0) return null;
  const summary = (
    <span className="text-[13px] text-muted tabular">
      {p.completed} von {p.planned} {p.planned === 1 ? "Einheit" : "Einheiten"} vollständig
      {p.partial ? ` · ${p.partial} teilweise` : ""}
      {p.skipped ? ` · ${p.skipped} übersprungen` : ""}
      {p.extra ? ` · ${p.extra} zusätzlich` : ""}
    </span>
  );
  if (!state.slots.length) return <div className="mt-3">{summary}</div>;
  return (
    <div className="mt-3">
      <ol className="flex gap-1.5" aria-label="Geplante Trainingstage dieser Woche">
        {state.slots.map((slot) => {
          const d = days.find((x) => x.id === slot.dayId)!;
          const s = state.resultByDay.get(d.id);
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
              <a href={`#${d.id}`} className={cn("block rounded-lg bg-surface px-1.5 py-2 text-center", slot.state === "skipped" && !s && "opacity-60")}>
                <span className="block text-[12px] text-muted">{WEEKDAY_LONG_DE[slot.weekday].slice(0, 2)}</span>
                <span className="block truncate text-[13px] font-medium">{d.name}</span>
                <span className={cn("mt-1 block truncate rounded px-1 text-[11px]", s ? statusTone(s.status) : slot.date === today && slot.state !== "skipped" ? "text-primary" : "text-muted")}>{label}</span>
              </a>
            </li>
          );
        })}
      </ol>
      <div className="mt-2">{summary}</div>
    </div>
  );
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
