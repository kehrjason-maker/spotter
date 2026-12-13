import { FreshOnReturn } from "@/components/layout/fresh-on-return";
import { ChevronDown, ChevronRight, CalendarDays, ChartNoAxesCombined, Check, Dumbbell, Plus, Search, Settings } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { cacheLife } from "next/cache";
import { TAB_CACHE } from "@/lib/tab-cache";
import { UpdatedNotice } from "@/components/training/updated-notice";
import { PageSkeleton } from "@/components/layout/page";
import { Card, SectionTitle } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { MUSCLE_LABELS_DE, type Muscle } from "@/lib/domain/muscles";
import { WEEKDAY_LONG_DE, formatNumberDe, weekStart } from "@/lib/dates";
import { cn } from "@/lib/cn";
import { requireUserInPrivateCache } from "@/server/auth";
import { early } from "@/server/parallel";
import { exerciseLookup, getCustomExercises } from "@/server/custom-exercises";
import { countSavedPlans, getActivePlan, getProfile, getWeek, type ActivePlan } from "@/server/queries";
import { moveTargets, type WeekSlot } from "@/lib/domain/training/week";
import { trainingState } from "@/lib/domain/training/next";
import { daySummary, type DaySummary } from "@/lib/domain/training/summary";
import { DaySchedule } from "@/components/training/day-schedule";
import { buildPlanTemplates, freeTemplate, getFatigueAssessment, getOpenSessions, getRecentSessions, getTrainingContext } from "@/server/workout-queries";
import { ActiveWorkoutBanner, StartWorkoutButton } from "@/components/workout/start-button";
import { statusLabel, statusTone } from "@/components/workout/status-label";
import type { WorkoutStatus } from "@/lib/domain/workout/status";
import type { WorkoutTemplate } from "@/lib/domain/workout/session";
import { addDays, todayInZone } from "@/lib/dates";
import { PendingShareBanner } from "@/components/import/plan-library";
import { PlanMenu } from "@/components/training/plan-actions";
import { PlanSummary, planCardData } from "@/components/training/plan-card";
import { activeMinutes } from "@/lib/domain/workout/session";
import { displayedPlanIssues } from "@/lib/domain/training/equipment";
import { explainPlan, NOTE_LABELS_DE } from "@/lib/domain/training/explain";
import type { Exercise } from "@/lib/domain/exercises/types";
import { recommendationHeadline } from "@/lib/domain/progression/display";
import { loadModeOf } from "@/lib/domain/exercises/load-mode";

export const metadata = { title: "Training" };

/** Zwischengespeichert (siehe FreshOnReturn): hängt bewusst nicht von der URL ab. */
async function TrainingContent() {
  "use cache: private";
  cacheLife(TAB_CACHE);
  const { supabase, userId } = await requireUserInPrivateCache();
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
      plan && profile
        ? buildPlanTemplates(supabase, userId, plan.version.training_days, plan.version.id, todayInZone(profile.timezone), context)
        : new Map<string, WorkoutTemplate>(),
    ),
  );
  const profile = await profileP;
  if (!profile?.onboarding_completed_at) redirect("/onboarding");
  const tz = profile.timezone;
  const today = todayInZone(tz);
  const monday = weekStart(today);
  const [plan, open, { sessions: weekSessions, overrides, lastPlanDayId }, context, fatigue, templates, savedCount, sessions] = await Promise.all([
    planP,
    openP,
    getWeek(supabase, userId, monday, tz),
    contextP,
    fatigueP,
    templatesP,
    savedCountP,
    getRecentSessions(supabase, userId, 12),
  ]);
  const recent = sessions.filter((session) => session.finalized_at).slice(0, 5);
  const days = plan?.version.training_days ?? [];
  // Zentrale Trainingslogik: dieselbe Funktion wie auf „Heute“.
  const state = trainingState({
    days,
    overrides,
    monday,
    today,
    sessions: weekSessions,
    lastTrainedDayId: lastPlanDayId,
    dateOf: (iso) => todayInZone(tz, new Date(iso)),
  });
  const slotByDay = new Map<string, WeekSlot>(state.slots.map((s) => [s.dayId, s]));
  const nextId = state.next.kind === "start" ? state.next.dayId : (state.next.upcoming?.dayId ?? null);
  const priorities = new Set(days.flatMap((d) => d.planned_exercises.filter((e) => e.is_priority).map((e) => e.target_muscle)));

  const lookup = exerciseLookup(await customP);
  const summaries = new Map(days.map((d) => [d.id, daySummary(d.planned_exercises, lookup)]));
  const dateLabel = new Intl.DateTimeFormat("de-DE", { dateStyle: "long", timeZone: tz });
  const trained = weekSessions.filter((s) => s.started_at && s.finalized_at && s.status !== "aborted");
  const calendar = Array.from({ length: 7 }, (_, index) => addDays(monday, index));

  return (
    <>
      <div className="training-view">
        <FreshOnReturn renderedAt={new Date().toISOString()} />
        <header className="-mx-4 mb-5 flex items-center justify-between border-b border-border bg-surface px-4 py-2 md:mx-0 md:rounded-xl">
          <div className="flex items-center gap-2 text-xl font-bold tracking-tight text-text">
            <span className="relative grid size-9 place-items-center rounded-xl border border-border text-[#59da90]">
              <Dumbbell size={19} className="-translate-y-1 rotate-45" />
              <Check size={14} strokeWidth={4} className="absolute bottom-0" />
            </span>
            Spotter
          </div>
          <Link href="/profile" aria-label="Profil und Einstellungen" className="grid size-11 place-items-center rounded-xl border border-border text-text">
            <Settings size={19} />
          </Link>
        </header>
        <p className="text-sm font-semibold tracking-widest text-muted">
          {new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(today))}
        </p>
        <h1 className="mt-1 mb-4 text-4xl font-bold tracking-tight">Training</h1>
        <UpdatedNotice />
        <PendingShareBanner />
        <div className="mb-4">
          <ActiveWorkoutBanner open={open} compact />
        </div>
        <div className="mb-5 grid grid-cols-2 gap-x-2 gap-y-1 text-[14px] font-semibold leading-tight text-muted [&>a]:flex [&>a]:min-h-12 [&>a]:items-center [&>a]:gap-2 [&>a]:rounded-xl [&>a]:px-1 [&>a:hover]:bg-bg [&_svg]:shrink-0">
          <button popoverTarget="week-calendar" className="flex items-center gap-2 px-1 text-left">
            <CalendarDays size={17} />
            <span className="[overflow-wrap:anywhere]">Trainingskalender</span>
          </button>
          <div className="flex items-center gap-2 px-1 [&_button]:h-auto [&_button]:min-h-12 [&_button]:p-0 [&_button]:text-left [&_button]:text-inherit">
            <Plus size={17} />
            <StartWorkoutButton template={freeTemplate(today, context)} label="Freies Training starten" spontaneous variant="ghost" size="sm" plain />
          </div>
          <Link href="/training/exercises">
            <Search size={17} />
            <span className="[overflow-wrap:anywhere]">Übungsbibliothek</span>
          </Link>
          <Link href="/progress#goals">
            <ChartNoAxesCombined size={17} />
            Trainingsziele
          </Link>
        </div>
        <div
          id="week-calendar"
          popover="auto"
          className="fixed inset-0 m-auto max-h-[85dvh] w-[min(92vw,26rem)] overflow-auto rounded-2xl border border-border bg-surface p-5 text-text backdrop:bg-black/60"
        >
          <h2 className="text-xl font-bold">Trainingskalender</h2>
          <WeekStrip state={state} days={days} today={today} />
          <ul className="my-4 divide-y divide-white/10">
            {calendar.map((date, i) => (
              <li key={date} className="flex justify-between gap-3 py-3 text-sm">
                <span>
                  {WEEKDAY_LONG_DE[i]} · {Number(date.slice(-2))}.
                </span>
                <span className="text-right text-muted">
                  {trained
                    .filter((s) => todayInZone(tz, new Date(s.started_at!)) === date)
                    .map((s) => "✓ " + s.name)
                    .join(", ") ||
                    state.slots
                      .filter((slot) => slot.date === date && slot.state !== "skipped")
                      .map((slot) => days.find((d) => d.id === slot.dayId)?.name)
                      .join(", ") ||
                    "–"}
                </span>
              </li>
            ))}
          </ul>
          <button popoverTarget="week-calendar" popoverTargetAction="hide" className="min-h-11 w-full rounded-xl bg-surface-2">
            Schließen
          </button>
        </div>
        <ol aria-label="Aktuelle Woche" className="mb-4 grid grid-cols-7 rounded-2xl border border-border bg-surface-2 p-2 text-center">
          {calendar.map((date, i) => (
            <li
              key={date}
              aria-current={date === today ? "date" : undefined}
              className={cn("rounded-xl py-1 text-xs text-muted", date === today && "bg-bg text-text")}
            >
              {WEEKDAY_LONG_DE[i].slice(0, 2)}
              <span className={cn("block text-base font-bold", date === today && "text-[#59da90]")}>{Number(date.slice(-2))}</span>
            </li>
          ))}
        </ol>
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
          </Card>
        ) : (
          <div className="space-y-6">
            {fatigue.recommendDeload ? (
              <Card aria-label="Entlastungswoche empfehlenswert">
                <SectionTitle>Entlastungswoche empfehlenswert</SectionTitle>
                <p className="text-sm">{fatigue.reason}</p>
                <p className="mt-2 text-[13px] text-muted">
                  So geht’s: diese Woche dieselben Übungen mit etwa der halben Satzzahl, etwas leichter und mit mehr Wiederholungen in Reserve. Danach wie
                  gewohnt weiter. Grundlage sind deine geschätzten Maximalwerte der letzten Einheiten und dein Check-in, kein fester Kalender.
                </p>
              </Card>
            ) : null}

            <section aria-labelledby="units" className="rounded-2xl border border-border bg-surface-2 p-4">
              <h2 id="units" className="mb-4 text-xl font-bold tracking-tight [overflow-wrap:anywhere]">
                {plan.name}
              </h2>
              <ul id="units-list" className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
                {days.map((day) => {
                  const sum = summaries.get(day.id)!;
                  const result = state.resultByDay.get(day.id);
                  const slot = slotByDay.get(day.id);
                  const isNext = day.id === nextId;
                  const direct = isNext && state.next.kind === "start" ? templates.get(day.id) : null;
                  const when =
                    slot?.state === "moved"
                      ? `diese Woche ${WEEKDAY_LONG_DE[slot.weekday]}`
                      : slot?.state === "skipped" && !state.trainedByDay.has(day.id)
                        ? "diese Woche übersprungen"
                        : day.weekday !== null
                          ? WEEKDAY_LONG_DE[day.weekday]
                          : null;
                  return (
                    <li key={day.id} id={day.id} className="relative scroll-mt-4">
                      <details className="group">
                        <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 px-3 py-3 hover:bg-bg [&::-webkit-details-marker]:hidden">
                          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#26392f] text-[#59da90]">
                            <Dumbbell size={17} className="rotate-45" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-2">
                              <span className="truncate text-[16px] font-semibold">{day.name}</span>
                              {result ? (
                                <span className={cn("shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium", statusTone(result.status))}>
                                  {statusLabel({ ...result, status: result.status as WorkoutStatus })}
                                </span>
                              ) : null}
                            </span>
                            <span className="block text-[13px] text-muted tabular">
                              {when ?? "Flexibel"} · {sum.exercises} {sum.exercises === 1 ? "Übung" : "Übungen"}
                            </span>
                          </span>
                          <ChevronRight className="size-4 shrink-0 text-muted transition-transform group-open:rotate-90" aria-hidden />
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
                                      {pe.is_priority ? (
                                        <span className="ml-2 rounded bg-primary-soft px-1.5 py-0.5 align-middle text-[12px] font-semibold text-primary">
                                          Priorität
                                        </span>
                                      ) : null}
                                    </p>
                                    <p className="text-[13px] text-muted tabular">
                                      {pe.sets} × {pe.rep_min}–{pe.rep_max}
                                      {head ? (
                                        <span
                                          className={cn(head.arrow === "up" ? "text-primary" : head.arrow === "down" ? "text-warning" : "text-text")}
                                          title={tpl?.recommendation?.reason}
                                        >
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
                            {!direct && templates.get(day.id) ? (
                              <StartWorkoutButton template={templates.get(day.id)!} label={`${day.name} starten`} variant="secondary" size="sm" />
                            ) : null}
                            {slot && !state.trainedByDay.has(day.id) && day.weekday !== null ? (
                              <DaySchedule
                                dayId={day.id}
                                dayName={day.name}
                                state={slot.state}
                                plannedWeekday={day.weekday}
                                targets={moveTargets(slot, monday, today).map((date) => ({
                                  date,
                                  weekday: (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${monday}T00:00:00Z`)) / 86400000,
                                }))}
                              />
                            ) : null}
                          </div>
                        </div>
                      </details>
                      {direct && (
                        <div className="flex justify-end px-3 pb-2 [&_button]:h-auto [&_button]:min-h-10 [&_button]:max-w-full [&_button]:break-all">
                          <StartWorkoutButton template={direct} label={`${day.name} starten`} plain size="sm" hideWhenOtherActive />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
              <ActivePlanSection
                plan={plan}
                equipmentAssumed={Boolean(context?.equipmentAssumed)}
                priorities={priorities}
                summaries={[...summaries.values()]}
                lookup={lookup}
                timeZone={tz}
                savedCount={savedCount}
              />
            </section>
          </div>
        )}
        <section className="mt-4 border-t border-border pt-4">
          <Link href="/training/history" className="flex min-h-11 items-center justify-between">
            <h2 className="text-lg font-bold">Trainingsverlauf</h2>
            <ChevronRight size={18} />
          </Link>
          {!recent.length && <p className="py-4 text-sm text-muted">Noch keine Trainings erfasst.</p>}
          <ul className="divide-y divide-border">
            {recent.map((session) => {
              const minutes =
                session.started_at && session.finished_at
                  ? activeMinutes({ startedAt: session.started_at, finishedAt: session.finished_at, pausedSeconds: session.paused_seconds })
                  : null;
              return (
                <li key={session.id}>
                  <Link href={`/training/history/${session.id}`} className="flex items-center gap-3 py-4">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#20312a] text-[#59da90]">
                      {session.status === "aborted" ? <Dumbbell size={16} /> : <Check size={17} />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{session.name}</p>
                      <p className="text-[13px] leading-6 text-muted">
                        {session.started_at && dateLabel.format(new Date(session.started_at))} · {statusLabel(session)}
                        {minutes !== null && ` · ${minutes} min`}
                      </p>
                    </div>
                    <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-border bg-surface">
                      <ChevronRight size={16} />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </>
  );
}

function ActivePlanSection({
  plan,
  equipmentAssumed,
  priorities,
  summaries,
  lookup,
  timeZone,
  savedCount,
}: {
  plan: ActivePlan;
  equipmentAssumed: boolean;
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
    issues: displayedPlanIssues(plan.version.issues ?? [], equipmentAssumed),
    dayMinutes: summaries.map((s) => s.minutes),
    hasPriorityExercises: plan.version.training_days.some((d) => d.planned_exercises.some((e) => e.is_priority)),
    frequencies: (plan.version.volume ?? []).filter((v) => v.directSets > 0).map((v) => v.frequency),
  });
  const plannedSets = summaries.reduce((n, s) => n + s.workingSets, 0);
  const volume = [...(plan.version.volume ?? [])]
    .filter((v) => v.targetSets > 0 || v.effectiveSets > 0)
    .sort((a, b) => Number(priorities.has(b.muscle)) - Number(priorities.has(a.muscle)) || b.effectiveSets - a.effectiveSets);
  return (
    <div>
      {volume.length ? (
        <details className="group mt-3">
          <summary className="inline-flex min-h-11 rounded-xl border border-border px-4 cursor-pointer list-none items-center justify-between text-sm font-medium [&::-webkit-details-marker]:hidden">
            <span>
              Wochenvolumen <span className="sr-only">· {plannedSets} geplante Arbeitssätze</span>
            </span>
            <ChevronDown className="h-4 w-4 text-muted transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <p className="mb-3 text-[13px] text-muted">
            Belastung je Muskel: Sätze als Hauptmuskel zählen voll, als Hilfsmuskel halb (übliche Näherung). Weil eine Übung mehrere Muskeln trainiert, ist die
            Summe größer als die {plannedSets} Arbeitssätze.
          </p>
          <ul className="space-y-2.5 pb-1">
            {volume.map((v) => {
              const indirect = Math.max(0, Math.round((v.effectiveSets - v.directSets) * 2 * 10) / 10);
              return (
                <li key={v.muscle} className="grid grid-cols-[8.5rem_1fr_auto] items-center gap-3 text-sm">
                  <span className={cn("truncate", priorities.has(v.muscle) && "font-semibold")}>{MUSCLE_LABELS_DE[v.muscle as Muscle] ?? v.muscle}</span>
                  <span className="h-2 overflow-hidden rounded-full bg-surface-2">
                    <span
                      className={cn("block h-full rounded-full", priorities.has(v.muscle) ? "bg-primary" : "bg-muted/60")}
                      style={{ width: `${Math.min(100, (v.effectiveSets / 22) * 100)}%` }}
                    />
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

      <details className="mt-3">
        <summary className="cursor-pointer py-2">Mein Plan</summary>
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
                    <span className={cn("shrink-0 font-medium", n.kind === "unmet" || n.kind === "warning" ? "text-warning" : "text-muted")}>
                      {NOTE_LABELS_DE[n.kind]}:
                    </span>
                    <span className="text-muted">{n.text}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            {explanation.details.length ? (
              <details className="mt-2">
                <summary className="flex h-10 cursor-pointer list-none items-center text-[13px] text-muted hover:text-text [&::-webkit-details-marker]:hidden">
                  Weitere Details
                </summary>
                <ul className="space-y-1.5 text-[13px] text-muted">
                  {explanation.details.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              </details>
            ) : null}
          </details>

          <div className="mt-3 flex flex-wrap gap-2 border-t border-border pt-3">
            <ButtonLink href={`/training/builder?plan=${plan.id}`} variant="secondary" size="sm">
              Plan bearbeiten
            </ButtonLink>
            <ButtonLink href="/training/import" variant="secondary" size="sm">
              Plan importieren
            </ButtonLink>
            <ButtonLink href="/training/plans" variant="ghost" size="sm">
              Meine Pläne{savedCount ? ` (${savedCount + 1})` : ""}
            </ButtonLink>
          </div>
        </div>
      </details>
    </div>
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
                <span
                  className={cn(
                    "mt-1 block truncate rounded px-1 text-[11px]",
                    s ? statusTone(s.status) : slot.date === today && slot.state !== "skipped" ? "text-primary" : "text-muted",
                  )}
                >
                  {label}
                </span>
              </a>
            </li>
          );
        })}
      </ol>
      <div className="mt-2">{summary}</div>
    </div>
  );
}

export default function TrainingPage() {
  return (
    <>
      <Suspense fallback={<PageSkeleton withTitle={false} />}>
        <TrainingContent />
      </Suspense>
    </>
  );
}
