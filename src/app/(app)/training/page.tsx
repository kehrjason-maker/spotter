import { FreshOnReturn } from "@/components/layout/fresh-on-return";
import { ChartNoAxesCombined, Check, ChevronRight, CircleDashed, FilePlus2, Search, X } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { cacheLife } from "next/cache";
import { TAB_CACHE } from "@/lib/tab-cache";
import { UpdatedNotice } from "@/components/training/updated-notice";
import { PageSkeleton, TabHeader } from "@/components/layout/page";
import { QuickLinks } from "@/components/ui/quick-links";
import { Card, IconTile, SectionLink, SectionTitle } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { WEEKDAY_LONG_DE, addDays, countDe, tabDate, todayInZone, weekStart } from "@/lib/dates";
import { cn } from "@/lib/cn";
import { requireUserInPrivateCache } from "@/server/auth";
import { early } from "@/server/parallel";
import { exerciseLookup, getCustomExercises } from "@/server/custom-exercises";
import { countSavedPlans, getActivePlan, getCurrentNutritionTarget, getProfile, getWeek } from "@/server/queries";
import { moveTargets, type WeekSlot } from "@/lib/domain/training/week";
import { trainingState } from "@/lib/domain/training/next";
import { daySummary, daySummaryText } from "@/lib/domain/training/summary";
import { buildCalendar } from "@/lib/domain/training/calendar";
import { muscleLevels, muscleLoad, rankedMuscles } from "@/lib/domain/training/muscle-map";
import { planWeek } from "@/lib/domain/training/plan-info";
import { DaySchedule } from "@/components/training/day-schedule";
import { DayDetail, DayMenu, OpenDayLink } from "@/components/training/day-detail";
import { MuscleMap } from "@/components/training/muscle-map";
import { WeekCalendar } from "@/components/training/week-calendar";
import {
  buildPlanTemplates,
  freeTemplate,
  getCalendarSessions,
  getDeloadState,
  getFatigueAssessment,
  getOpenSessions,
  getRecentSessions,
  getTrainingContext,
} from "@/server/workout-queries";
import { StartWorkoutButton } from "@/components/workout/start-button";
import { TrainingHero } from "@/components/workout/today-hero";
import { WhenParam } from "@/components/layout/url-variant";
import { ClearOnboardingDraft } from "@/components/onboarding/clear-draft";
import { statusLabel, statusTone } from "@/components/workout/status-label";
import type { WorkoutStatus } from "@/lib/domain/workout/status";
import type { WorkoutTemplate } from "@/lib/domain/workout/session";
import { PendingShareBanner } from "@/components/import/plan-library";
import { PlanMenu } from "@/components/training/plan-actions";
import { DeloadBanner, DeloadStartButton } from "@/components/training/deload";
import { deloadSets } from "@/lib/domain/training/deload";
import { activeMinutes } from "@/lib/domain/workout/session";
import { recommendationHeadline } from "@/lib/domain/progression/display";
import { loadModeOf } from "@/lib/domain/exercises/load-mode";
import { equipmentLine } from "@/lib/domain/exercises/equipment-line";
import { ExerciseThumb } from "@/components/training/exercise-thumb";

export const metadata = { title: "Training" };

/** Kalender: so viele Wochen zurück und voraus lässt sich blättern. */
const CALENDAR_WEEKS_BACK = 8;
const CALENDAR_WEEKS_AHEAD = 4;
/** Übungsbilder je Tageskarte, der Rest als „+N“. */
const CARD_THUMBS = 4;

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
  const fatigueP = early(
    profileP.then((p) => {
      const tz = p?.timezone ?? "Europe/Berlin";
      return getFatigueAssessment(supabase, userId, todayInZone(tz), tz);
    }),
  );
  const deloadP = early(profileP.then((p) => getDeloadState(supabase, userId, todayInZone(p?.timezone ?? "Europe/Berlin"))));
  // Nur für den Willkommensgruß direkt nach dem Onboarding (?welcome=1): die Strategie aus dem Ziel.
  const targetP = early(profileP.then((p) => getCurrentNutritionTarget(supabase, userId, todayInZone(p?.timezone ?? "Europe/Berlin"))));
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
  const [plan, open, { sessions: weekSessions, overrides, lastPlanDayId }, context, fatigue, templates, savedCount, sessions, calendarSessions, deload] =
    await Promise.all([
      planP,
      openP,
      getWeek(supabase, userId, monday, tz),
      contextP,
      fatigueP,
      templatesP,
      savedCountP,
      getRecentSessions(supabase, userId, 12),
      // Einen Tag Puffer für Zeitzonen; die Zuordnung zum Tag passiert unten in der Zeitzone des Nutzers.
      getCalendarSessions(supabase, userId, `${addDays(monday, -CALENDAR_WEEKS_BACK * 7 - 1)}T00:00:00Z`),
      deloadP,
    ]);
  const deloadActive = deload.active;
  const strategy = (((await targetP)?.explanation?.strategy as string[] | undefined) ?? []).filter(Boolean);
  const recent = sessions.filter((session) => session.finalized_at).slice(0, 5);
  const days = plan?.version.training_days ?? [];
  const planStartedOn = plan ? todayInZone(tz, new Date(plan.created_at)) : null;
  // Zentrale Trainingslogik: eine Quelle für Hauptaktion, Kalender und Tageskarten.
  const state = trainingState({
    days,
    overrides,
    monday,
    today,
    sessions: weekSessions,
    lastTrainedDayId: lastPlanDayId,
    dateOf: (iso) => todayInZone(tz, new Date(iso)),
    planStartedOn,
  });
  const slotByDay = new Map<string, WeekSlot>(state.slots.map((s) => [s.dayId, s]));
  const lookup = exerciseLookup(await customP);
  // In der Entlastungswoche zeigen Karten und Tagesansicht die tatsächlichen (halbierten) Sätze.
  const summaries = new Map(
    days.map((d) => [d.id, daySummary(deloadActive ? d.planned_exercises.map((pe) => ({ ...pe, sets: deloadSets(pe.sets) })) : d.planned_exercises, lookup)]),
  );
  const dateLabel = new Intl.DateTimeFormat("de-DE", { dateStyle: "long", timeZone: tz });
  const dayById = (id: string | null | undefined) => (id ? (days.find((d) => d.id === id) ?? null) : null);
  const nextDay = state.next.kind === "start" ? dayById(state.next.dayId) : null;
  const upcomingDay = state.next.kind === "rest" ? dayById(state.next.upcoming?.dayId) : null;
  const hero = heroFor();
  const free = freeTemplate(today, context);

  /** Genau eine Hauptaktion oben: Ergebnis von heute, sonst heute geplant, sonst nachholen, sonst Ruhetag. */
  function heroFor(): Omit<Parameters<typeof TrainingHero>[0], "free" | "open" | "week"> {
    if (!plan)
      return {
        eyebrow: "Training",
        title: "Wie möchtest du starten?",
        note: "Lass dir einen Plan erstellen, bau deinen eigenen, übernimm deinen Plan aus Hevy oder Alpha Progression oder trainiere einfach frei.",
        cta: { href: "/training/generate", label: "Plan erstellen lassen" },
        secondary: { href: "/training/import", label: "Plan importieren" },
        links: [{ href: "/training/builder", label: "Eigenen Plan bauen" }],
      };
    const aborted = state.abortedToday;
    const abortedNote = aborted ? `${aborted.is_spontaneous ? "Freies Training" : aborted.name} wurde abgebrochen und zählt nicht als erledigt.` : null;
    const todaySession = state.trainedToday;
    if (todaySession)
      return {
        eyebrow: todaySession.status === "completed" ? "Training abgeschlossen" : "Teilweise absolviert",
        title: todaySession.name,
        href: `/training/history/${todaySession.id}`,
        note:
          [
            todaySession.status === "partial" && todaySession.completion_ratio !== null
              ? `${Math.round(Number(todaySession.completion_ratio) * 100)} % der geplanten Sätze absolviert.`
              : null,
            nextDay ? `Als Nächstes: ${nextDay.name}.` : upcomingDay ? `Als Nächstes: ${upcomingDay.name}.` : null,
          ]
            .filter(Boolean)
            .join(" ") || null,
      };
    if (state.next.kind === "start" && nextDay) {
      const n = state.next;
      const sum = summaries.get(nextDay.id);
      const meta = sum ? `${deloadActive ? "Entlastungswoche · " : ""}${countDe(sum.exercises, "Übung", "Übungen")}${sum.minutes ? ` · ca. ${sum.minutes} min` : ""}` : null;
      return {
        eyebrow: n.reason === "today" ? "Heute geplant" : n.reason === "overdue" ? "Offen – nachholen" : n.reason === "first" ? "Deine erste Einheit" : "Nächste Einheit",
        title: nextDay.name,
        meta,
        dayId: nextDay.id,
        template: templates.get(nextDay.id) ?? null,
        startLabel: n.reason === "overdue" ? `${nextDay.name} nachholen` : `${nextDay.name} starten`,
        // Flexible Pläne: jede Einheit wählbar (Liste weiter unten).
        links: days.length > 1 ? [{ href: "/training#units", label: "Andere Einheit wählen" }] : undefined,
        note:
          abortedNote ??
          (n.reason === "overdue" && n.slot
            ? `War für ${WEEKDAY_LONG_DE[n.slot.weekday]} geplant und ist noch offen. Heute ist sonst nichts geplant.`
            : n.reason === "first"
              ? nextDay.weekday !== null && nextDay.weekday !== undefined
                ? `Geplant ab ${WEEKDAY_LONG_DE[nextDay.weekday]}, du kannst aber direkt starten.`
                : "Wochentage sind flexibel."
              : null),
      };
    }
    if (state.next.kind === "rest") {
      const n = state.next;
      const upcoming = upcomingDay && n.upcoming?.slot ? `Nächste Einheit: ${upcomingDay.name} am ${WEEKDAY_LONG_DE[n.upcoming.slot.weekday]}.` : upcomingDay ? `Nächste Einheit: ${upcomingDay.name}.` : null;
      return {
        eyebrow: n.reason === "week_done" ? "Wochenplan" : "Ruhetag",
        title: n.reason === "week_done" ? (state.progress.skipped ? "Keine offenen Einheiten" : "Alle Einheiten erledigt") : "Heute ist nichts geplant",
        links: days.length ? [{ href: "/training#units", label: "Trotzdem eine Einheit wählen" }] : undefined,
        note:
          [
            abortedNote,
            n.reason === "skipped_today" && dayById(n.skippedDayId) ? `${dayById(n.skippedDayId)!.name} ist diese Woche übersprungen.` : null,
            n.reason === "week_done" ? (upcomingDay ? `Zusätzlich möglich: ${upcomingDay.name}.` : null) : upcoming,
          ]
            .filter(Boolean)
            .join(" ") || null,
      };
    }
    return { eyebrow: "Training", title: "Keine Einheit gefunden", note: "Wähle unten eine Einheit aus deinem Plan." };
  }

  const week = planStartedOn ? planWeek(planStartedOn, today) : null;
  const weeks = buildCalendar({
    today,
    monday,
    weeksBack: CALENDAR_WEEKS_BACK,
    weeksAhead: CALENDAR_WEEKS_AHEAD,
    sessions: calendarSessions
      .filter((x) => x.started_at)
      .map((x) => ({ id: x.id, name: x.name, status: x.status, date: todayInZone(tz, new Date(x.started_at)), finalized: Boolean(x.finalized_at) })),
    slots: state.slots,
    trainedDayIds: new Set(state.trainedByDay.keys()),
    days: days.map((d) => ({ id: d.id, name: d.name, weekday: d.weekday })),
    makeUpDayId: state.next.kind === "start" && state.next.reason === "overdue" ? state.next.dayId : null,
  });

  return (
    <>
      <div>
        <FreshOnReturn renderedAt={new Date().toISOString()} />
        <WhenParam name="welcome" value="1">
          <ClearOnboardingDraft />
        </WhenParam>
        <TabHeader eyebrow={tabDate(today)} title="Training" />
        {strategy.length ? (
          <WhenParam name="welcome" value="1">
            <Card className="mb-5">
              <SectionTitle>Deine Strategie</SectionTitle>
              {profile.display_name ? <p className="-mt-1 mb-2 text-[15px] text-muted">Willkommen, {profile.display_name}. So ist dein Start aufgebaut:</p> : null}
              <ul className="space-y-2 text-[15px]">
                {strategy.map((s) => (
                  <li key={s} className="flex gap-2">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
                    <span>{s}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </WhenParam>
        ) : null}
        <UpdatedNotice />
        <PendingShareBanner />
        <div className="mb-5">
          <TrainingHero {...hero} free={free} open={open} week={plan ? state.progress : null} />
        </div>
        <WeekCalendar weeks={weeks} currentIndex={CALENDAR_WEEKS_BACK} today={today} />
        {!plan ? (
          <div className="mb-5 flex flex-wrap gap-2">
            <ButtonLink href="/training/plans" variant="ghost">
              Meine Pläne
            </ButtonLink>
          </div>
        ) : (
          <div className="mb-5 space-y-4">
            {deloadActive ? <DeloadBanner endsOn={deloadActive.endsOn} /> : null}
            {!deloadActive && fatigue.recommendDeload ? (
              <Card aria-label="Entlastungswoche empfehlenswert">
                <SectionTitle>Entlastungswoche empfehlenswert</SectionTitle>
                <p className="text-sm">{fatigue.reason}</p>
                <p className="mt-2 text-[13px] text-muted">
                  Grundlage sind deine geschätzten Maximalwerte der letzten Einheiten und dein Check-in, kein fester Kalender. Spotter halbiert eine Woche lang
                  die Sätze bei gleichem Gewicht und mehr Reserve; danach geht es wie gewohnt weiter.
                </p>
                <DeloadStartButton className="mt-3 w-full" />
              </Card>
            ) : null}

            <section aria-labelledby="units">
              <div className="mb-2 flex items-start gap-2">
                <Link href={`/training/plans/${plan.id}`} className="group min-w-0 flex-1 rounded-xl py-1">
                  <h2 id="units" className="text-xl font-bold tracking-tight [overflow-wrap:anywhere] group-hover:underline">
                    {plan.name}
                  </h2>
                  <p className="text-[13px] text-muted tabular">
                    <span className="font-medium text-primary">Aktiver Plan</span>
                    {week ? ` · Woche ${week}` : ""}
                  </p>
                </Link>
                <SectionLink href="/training/plans" quiet className="my-0 mt-1.5 shrink-0">
                  Meine Pläne{savedCount ? ` (${savedCount + 1})` : ""}
                </SectionLink>
                <PlanMenu plan={{ id: plan.id, name: plan.name, isActive: true, archived: false }} withCreate canStartDeload={!deloadActive} />
              </div>
              <ul id="units-list" className="space-y-2">
                {days.map((day, dayIndex) => {
                  const sum = summaries.get(day.id)!;
                  const result = state.resultByDay.get(day.id);
                  const slot = slotByDay.get(day.id);
                  const skipped = overrides.some((o) => o.trainingDayId === day.id && o.action === "skip") && !state.trainedByDay.has(day.id);
                  const isNext = !result && !skipped && state.next.kind === "start" && state.next.dayId === day.id;
                  const when =
                    slot?.state === "moved"
                      ? `diese Woche ${WEEKDAY_LONG_DE[slot.weekday]}`
                      : skipped
                        ? "diese Woche übersprungen"
                        : day.weekday !== null
                          ? WEEKDAY_LONG_DE[day.weekday]
                          : "Flexibel";
                  const badge = result ? (
                    <span className={cn("shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium", statusTone(result.status))}>
                      {statusLabel({ ...result, status: result.status as WorkoutStatus })}
                    </span>
                  ) : skipped ? (
                    <span className="shrink-0 rounded bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium text-muted">Übersprungen</span>
                  ) : isNext ? (
                    <span className="shrink-0 rounded bg-primary-soft px-1.5 py-0.5 text-[11px] font-medium text-primary">Als Nächstes</span>
                  ) : null;
                  const template = templates.get(day.id);
                  const load = muscleLoad(
                    day.planned_exercises.map((pe) => ({ exerciseId: pe.exercise_id, sets: deloadActive ? deloadSets(pe.sets) : pe.sets })),
                    lookup,
                  );
                  const shown = day.planned_exercises.slice(0, CARD_THUMBS);
                  const more = day.planned_exercises.length - shown.length;
                  return (
                    <li key={day.id} id={day.id} className="scroll-mt-4">
                      <OpenDayLink
                        dayId={day.id}
                        className={cn(
                          "block rounded-card border bg-surface p-4 transition-colors hover:bg-surface-2/60 active:bg-surface-2",
                          isNext ? "border-primary/70" : "border-transparent",
                          skipped && "opacity-70",
                        )}
                      >
                        <span className="flex items-start gap-3">
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-2">
                              <span className="truncate text-[17px] font-semibold">{day.name}</span>
                              {badge}
                            </span>
                            <span className="mt-0.5 block text-[13px] text-muted tabular">
                              {when} · {daySummaryText(sum)}
                            </span>
                          </span>
                          <ChevronRight className="mt-1 size-5 shrink-0 text-muted" aria-hidden />
                        </span>
                        {day.planned_exercises.length ? (
                          <span className="mt-3 flex items-center gap-1.5" aria-hidden>
                            {shown.map((pe) => (
                              <ExerciseThumb key={pe.id} exercise={lookup(pe.exercise_id)} size="xs" />
                            ))}
                            {more > 0 ? (
                              <span className="grid size-9 place-items-center rounded-lg bg-surface-2 text-[12px] font-semibold text-muted tabular">
                                +{more}
                              </span>
                            ) : null}
                          </span>
                        ) : null}
                      </OpenDayLink>
                      <DayDetail
                        dayId={day.id}
                        title={day.name}
                        menu={<DayMenu planId={plan.id} planName={plan.name} dayIndex={dayIndex} dayName={day.name} canStartDeload={!deloadActive} />}
                        footer={!skipped && template ? <StartWorkoutButton template={template} label="Training starten" size="lg" className="w-full" /> : null}
                      >
                        <p className="text-[13px] text-muted">
                          {plan.name}
                          {week ? ` · Woche ${week}` : ""} · Tag {dayIndex + 1} von {days.length}
                        </p>
                        <h2 className="mt-0.5 text-[28px] font-bold leading-tight tracking-tight [overflow-wrap:anywhere]">{day.name}</h2>
                        <p className="mt-1 flex flex-wrap items-center gap-2 text-[14px] text-muted">
                          {badge}
                          <span>{when}</span>
                        </p>
                        {deloadActive ? (
                          <p className="mt-3 rounded-xl bg-surface px-3 py-2 text-[13px]">
                            <span className="font-semibold">Entlastungswoche:</span> halbe Sätze, gleiches Gewicht, 2 Wdh. mehr in Reserve.
                          </p>
                        ) : null}
                        <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
                          <div className="rounded-xl bg-surface px-2 py-2.5">
                            <dt className="text-[12px] text-muted">Übungen</dt>
                            <dd className="text-[20px] font-bold tabular">{sum.exercises}</dd>
                          </div>
                          <div className="rounded-xl bg-surface px-2 py-2.5">
                            <dt className="text-[12px] text-muted">Arbeitssätze</dt>
                            <dd className="text-[20px] font-bold tabular">{sum.workingSets}</dd>
                          </div>
                          <div className="rounded-xl bg-surface px-2 py-2.5">
                            <dt className="text-[12px] text-muted">Dauer</dt>
                            <dd className="text-[20px] font-bold tabular">
                              {sum.minutes ? `~${sum.minutes}` : "–"}
                              <span className="text-[13px] font-medium text-muted"> min</span>
                            </dd>
                          </div>
                        </dl>
                        <MuscleMap className="mt-3" levels={muscleLevels(load)} legend={rankedMuscles(load)} />
                        <h3 className="mt-5 mb-1 text-[15px] font-semibold">Übungen</h3>
                        <ol className="divide-y divide-border">
                          {day.planned_exercises.map((pe) => {
                            const ex = lookup(pe.exercise_id);
                            const tpl = template?.exercises.find((t) => t.plannedExerciseId === pe.id);
                            const head = recommendationHeadline(tpl?.recommendation, loadModeOf(pe.exercise_id));
                            return (
                              <li key={pe.id}>
                                <Link href={`/training/exercises/${pe.exercise_id}`} className="flex items-center gap-3 py-2.5">
                                  <ExerciseThumb exercise={ex} />
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate text-[15px] font-medium">
                                      {ex?.nameDe ?? pe.exercise_id}
                                      {pe.is_priority ? (
                                        <span className="ml-2 rounded bg-primary-soft px-1.5 py-0.5 align-middle text-[12px] font-semibold text-primary">
                                          Priorität
                                        </span>
                                      ) : null}
                                    </span>
                                    <span className="block truncate text-[13px] text-muted tabular">
                                      {equipmentLine(ex)} · {tpl?.plan?.sets ?? pe.sets} × {pe.rep_min === pe.rep_max ? pe.rep_min : `${pe.rep_min}–${pe.rep_max}`} Wdh.
                                      {(tpl?.plan?.targetRir ?? pe.target_rir) !== null ? ` · RIR ${tpl?.plan?.targetRir ?? pe.target_rir}` : ""}
                                    </span>
                                    {head ? (
                                      <span
                                        className={cn(
                                          "block truncate text-[13px] tabular",
                                          head.arrow === "up" ? "text-primary" : head.arrow === "down" ? "text-warning" : "text-text",
                                        )}
                                        title={tpl?.recommendation?.reason}
                                      >
                                        <span aria-hidden>{head.arrow === "up" ? "↑ " : head.arrow === "down" ? "↓ " : "→ "}</span>
                                        {head.text}
                                      </span>
                                    ) : null}
                                  </span>
                                  <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
                                </Link>
                              </li>
                            );
                          })}
                        </ol>
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          {result ? (
                            <ButtonLink href={`/training/history/${result.id}`} variant="secondary" size="sm">
                              Training ansehen
                            </ButtonLink>
                          ) : null}
                          {!state.trainedByDay.has(day.id) ? (
                            <DaySchedule
                              dayId={day.id}
                              dayName={day.name}
                              state={slot?.state ?? (skipped ? "skipped" : "planned")}
                              plannedWeekday={day.weekday}
                              targets={
                                !slot
                                  ? []
                                  : moveTargets(slot, monday, today).map((date) => ({
                                      date,
                                      weekday: (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${monday}T00:00:00Z`)) / 86400000,
                                    }))
                              }
                            />
                          ) : null}
                        </div>
                      </DayDetail>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>
        )}
        <QuickLinks>
          <Link href="/training/exercises">
            <Search size={17} />
            <span className="[overflow-wrap:anywhere]">Übungsbibliothek</span>
          </Link>
          <Link href="/training/new">
            <FilePlus2 size={17} />
            Plan erstellen
          </Link>
          <Link href="/progress#goals">
            <ChartNoAxesCombined size={17} />
            Trainingsziele
          </Link>
        </QuickLinks>
        <section className="border-t border-border pt-4">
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
                    <IconTile className={statusTone(session.status)}>
                      {session.status === "completed" ? <Check size={17} /> : session.status === "partial" ? <CircleDashed size={17} /> : <X size={17} />}
                    </IconTile>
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

export default function TrainingPage() {
  return (
    <>
      <Suspense fallback={<PageSkeleton withTitle={false} />}>
        <TrainingContent />
      </Suspense>
    </>
  );
}
