import { isEnabled } from "@/config/features";
import { Camera, ChevronRight, Lightbulb, Plus, ScanBarcode } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ClearOnboardingDraft } from "@/components/onboarding/clear-draft";
import { PageHeader, PageSkeleton } from "@/components/layout/page";
import { PendingShareBanner } from "@/components/import/plan-library";
import { WeightForm } from "@/components/progress/weight-form";
import { Card, SectionTitle } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress";
import { weightInsight } from "@/lib/domain/insights";
import { weightTrend } from "@/lib/domain/nutrition/adaptive";
import { addDays, formatNumberDe, todayInZone, WEEKDAY_LONG_DE, weekdayInZone, weekStart } from "@/lib/dates";
import { requireUser } from "@/server/auth";
import { early } from "@/server/parallel";
import { exerciseLookup, getCustomExercises } from "@/server/custom-exercises";
import { buildPlanTemplates, freeTemplate, getOpenSessions, getTrainingContext } from "@/server/workout-queries";
import { ActiveWorkoutBanner, StartWorkoutButton } from "@/components/workout/start-button";
import { statusLabel, statusTone } from "@/components/workout/status-label";
import type { WorkoutStatus } from "@/lib/domain/workout/status";
import { cn } from "@/lib/cn";
import { QuickRelog } from "@/components/nutrition/quick-relog";
import { suggestSlot } from "@/lib/domain/nutrition/diary";
import { getRecentEntries } from "@/server/food-queries";
import { buttonClass } from "@/components/ui/button";
import { getActivePlan, getCurrentNutritionTarget, getFoodTotals, getProfile, getWeek, getWeightLogs } from "@/server/queries";
import { doneByDay, dueToday, flexibleDays, nextFlexibleDay, nextSlot, weekProgress, weekSchedule } from "@/lib/domain/training/week";

export const metadata = { title: "Heute" };

function greeting(timeZone: string): string {
  const h = Number(new Intl.DateTimeFormat("de-DE", { timeZone, hour: "numeric", hour12: false }).format(new Date()));
  if (h < 11) return "Guten Morgen";
  if (h < 18) return "Hallo";
  return "Guten Abend";
}

async function TodayContent({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { supabase, userId } = await requireUser();
  // Datumsunabhängige Abfragen starten sofort, parallel zum Profil (das nur die Zeitzone liefert).
  const customP = early(getCustomExercises(supabase, userId));
  const planP = early(getActivePlan(supabase, userId));
  const openP = early(getOpenSessions(supabase, userId));
  const contextP = early(getTrainingContext(supabase, userId));
  const recentP = early(getRecentEntries(supabase, userId, 1));
  const profile = await getProfile(supabase, userId);
  if (!profile?.onboarding_completed_at) redirect("/onboarding");

  const tz = profile.timezone;
  const today = todayInZone(tz);
  const weekday = weekdayInZone(tz);
  const monday = weekStart(today);

  const [plan, target, food, weights, { sessions, overrides, lastPlanDayId }, open, context, recent] = await Promise.all([
    planP,
    getCurrentNutritionTarget(supabase, userId, today),
    getFoodTotals(supabase, userId, today),
    getWeightLogs(supabase, userId, addDays(today, -60)),
    getWeek(supabase, userId, monday),
    openP,
    contextP,
    recentP,
  ]);
  const hour = Number(new Intl.DateTimeFormat("de-DE", { hour: "numeric", hourCycle: "h23", timeZone: tz }).format(new Date()));
  const slot = suggestSlot(hour);

  const days = plan?.version.training_days ?? [];
  // Gleiche Wochenlogik wie auf der Trainingsseite (Überspringen/Verschieben berücksichtigt).
  const slots = weekSchedule(days, overrides, monday);
  const done = doneByDay(sessions);
  const dueSlot = dueToday(slots, done, today)[0] ?? null;
  const todayDay = dueSlot ? (days.find((d) => d.id === dueSlot.dayId) ?? null) : null;
  const skippedToday = slots.find((s) => s.state === "skipped" && s.plannedDate === today && !done.has(s.dayId));
  const skippedTodayName = skippedToday ? (days.find((d) => d.id === skippedToday.dayId)?.name ?? null) : null;
  const next = nextSlot(slots, done, today);
  const nextDay = next ? (days.find((d) => d.id === next.dayId) ?? null) : null;
  // Verpasste Einheit direkt nachholbar machen (ein Tipp statt Umweg über die Trainingsseite).
  const overdueDay = !todayDay && nextDay && next && next.date < today ? nextDay : null;
  // Flexible Tage (ohne Wochentag): nächste Einheit der Rotation ist startklar, solange sie diese Woche offen ist.
  const flexIds = flexibleDays(days).map((d) => d.id);
  const flexId = !todayDay && !overdueDay ? nextFlexibleDay(flexIds, lastPlanDayId, done) : null;
  const flexDay = flexId && !done.has(flexId) ? (days.find((d) => d.id === flexId) ?? null) : null;
  const mainDay = todayDay ?? flexDay;
  const startable = mainDay ?? overdueDay;
  const templates = plan && startable ? await buildPlanTemplates(supabase, userId, [startable], plan.version.id, today, context) : new Map();
  const todaySession =
    sessions
      .filter((s) => s.finalized_at && s.started_at && todayInZone(tz, new Date(s.started_at)) === today)
      .sort((a, b) => (b.started_at ?? "").localeCompare(a.started_at ?? ""))[0] ?? null;

  // Status gespeicherter Workouts wird beim Abschluss zentral über deriveWorkoutStatus berechnet und gespeichert.
  const progress = weekProgress(slots, sessions, flexIds);
  const plannedSessions = progress.planned;
  const completedThisWeek = progress.completed;

  const trend = weightTrend(weights.map((w) => ({ date: w.measured_on, weightKg: w.weight_kg })));
  const latest = weights.at(-1) ?? null;
  const latestTrend = trend.at(-1)?.trendKg ?? null;
  const planned = (target?.explanation?.plannedWeeklyChangeKg as number | undefined) ?? null;
  const insight = weightInsight(
    weights.map((w) => ({ date: w.measured_on, weightKg: w.weight_kg })),
    planned,
    today,
  );
  const strategy = (target?.explanation?.strategy as string[] | undefined) ?? [];
  const welcome = sp.welcome === "1";
  // Verknüpfung Training/Ernährung: nur eine Beobachtung aus vorhandenen Daten, ab dem frühen Abend.
  const trainedProteinGap =
    todaySession && target && hour >= 17 && food.entries > 0 && food.missingProtein === 0 && food.proteinG < target.protein_g * 0.7
      ? Math.round(target.protein_g - food.proteinG)
      : null;

  const lookup = exerciseLookup(await customP);
  return (
    <>
      {welcome ? <ClearOnboardingDraft /> : null}
      <PageHeader title={`${greeting(tz)}${profile.display_name ? `, ${profile.display_name}` : ""}`} subtitle={`${WEEKDAY_LONG_DE[weekday]}`} />

      <div className="space-y-4">
        <PendingShareBanner />
        <ActiveWorkoutBanner open={open} />
        {welcome && strategy.length ? (
          <Card className="border border-primary/30">
            <SectionTitle>Deine Strategie</SectionTitle>
            <ul className="space-y-2 text-[15px]">
              {strategy.map((s) => (
                <li key={s} className="flex gap-2">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
                  <span>{s}</span>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}

        {/* Training */}
        <Card>
          <SectionTitle
            action={
              <span className="text-sm text-muted tabular">
                {completedThisWeek} / {plannedSessions} diese Woche
              </span>
            }
          >
            Training
          </SectionTitle>
          {!plan ? (
            <p className="text-sm text-muted">Kein aktiver Trainingsplan.</p>
          ) : todaySession ? (
            <Link href={`/training/history/${todaySession.id}`} className="-m-2 flex items-center gap-3 rounded-xl p-2 hover:bg-surface-2">
              <div className="flex-1">
                <p className="text-lg font-semibold">{todaySession.name}</p>
                <span className={cn("mt-1 inline-block rounded-md px-2 py-0.5 text-xs font-medium", statusTone(todaySession.status))}>
                  {statusLabel({ ...todaySession, status: todaySession.status as WorkoutStatus })}
                </span>
              </div>
              <ChevronRight className="h-5 w-5 text-muted" />
            </Link>
          ) : mainDay ? (
            <div>
              <Link href={`/training#${mainDay.id}`} className="-m-2 flex items-center gap-3 rounded-xl p-2 hover:bg-surface-2">
                <div className="flex-1">
                  {mainDay === flexDay ? <p className="text-xs font-medium text-muted">Nächste Einheit · flexibel</p> : null}
                  <p className="text-lg font-semibold">{mainDay.name}</p>
                  <p className="text-sm text-muted">
                    {mainDay.planned_exercises.length} Übungen ·{" "}
                    {mainDay.planned_exercises
                      .slice(0, 3)
                      .map((e) => lookup(e.exercise_id)?.nameDe.replace(/ \(.*\)$/, ""))
                      .join(", ")}
                  </p>
                </div>
                <ChevronRight className="h-5 w-5 text-muted" />
              </Link>
              <div className="mt-3 flex flex-wrap gap-2">
                {templates.get(mainDay.id) ? (
                  <StartWorkoutButton template={templates.get(mainDay.id)!} label={`${mainDay.name} starten`} hideWhenOtherActive />
                ) : null}
                <StartWorkoutButton template={freeTemplate(today, context)} label="Freies Training starten" spontaneous variant="secondary" hideWhenOtherActive />
              </div>
            </div>
          ) : (
            <div>
              <p className="text-lg font-semibold">Ruhetag</p>
              {skippedTodayName ? <p className="text-sm text-muted">{skippedTodayName} ist diese Woche übersprungen.</p> : null}
              {flexIds.length && !flexDay && !overdueDay ? <p className="text-sm text-muted">Alle flexiblen Einheiten dieser Woche sind erledigt.</p> : null}
              {nextDay && next ? (
                <p className="text-sm text-muted">
                  {next.date < today
                    ? `Noch offen: ${nextDay.name} (war ${WEEKDAY_LONG_DE[next.weekday]}) – du kannst es heute nachholen.`
                    : `Nächstes Training: ${nextDay.name} am ${WEEKDAY_LONG_DE[next.weekday]}`}
                </p>
              ) : null}
              <div className="mt-3 flex flex-wrap gap-2">
                {overdueDay && templates.get(overdueDay.id) ? (
                  <StartWorkoutButton template={templates.get(overdueDay.id)!} label={`${overdueDay.name} nachholen`} hideWhenOtherActive />
                ) : null}
                <StartWorkoutButton
                  template={freeTemplate(today, context)}
                  label={overdueDay ? "Freies Training" : "Freies Training starten"}
                  spontaneous
                  variant="secondary"
                  size={overdueDay ? "md" : "sm"}
                  hideWhenOtherActive
                />
              </div>
            </div>
          )}
          <ProgressBar className="mt-4" value={completedThisWeek} max={Math.max(1, plannedSessions)} label="Trainingswoche" />
        </Card>

        {/* Ernährung */}
        <Card>
          <SectionTitle action={<Link href="/nutrition" className="text-sm text-muted hover:text-text">Details</Link>}>Ernährung heute</SectionTitle>
          {target ? (
            <div className="space-y-4">
              <MacroRow label="Kalorien" value={food.kcal} target={target.kcal} unit="kcal" missing={food.missingKcal} />
              <MacroRow label="Protein" value={food.proteinG} target={target.protein_g} unit="g" missing={food.missingProtein} />
              {food.entries === 0 ? <p className="text-sm text-muted">Heute noch nichts erfasst.</p> : null}
            </div>
          ) : (
            <p className="text-sm text-muted">Noch kein Kalorienziel festgelegt.</p>
          )}
          <div className={cn("mt-4 grid gap-2", isEnabled("mealScanOnToday") ? "grid-cols-3" : "grid-cols-2")}>
            <Link href={`/nutrition?add=${slot}`} className={buttonClass("secondary", "md", "whitespace-nowrap px-2 text-sm")}>
              <Plus className="h-4 w-4" /> Eintragen
            </Link>
            {isEnabled("mealScanOnToday") ? (
              <Link href={`/nutrition?add=${slot}&mode=photo`} className={buttonClass("secondary", "md", "whitespace-nowrap px-2 text-sm")}>
                <Camera className="h-4 w-4" /> Foto
              </Link>
            ) : null}
            <Link href={`/nutrition?add=${slot}&mode=scan`} className={buttonClass("secondary", "md", "whitespace-nowrap px-2 text-sm")}>
              <ScanBarcode className="h-4 w-4" /> Barcode
            </Link>
          </div>
          {recent[0] ? (
            <div className="mt-2">
              <QuickRelog entry={recent[0]} date={today} slot={slot} />
            </div>
          ) : null}
        </Card>

        {/* Gewicht */}
        <Card id="weight">
          <SectionTitle action={<Link href="/progress" className="text-sm text-muted hover:text-text">Verlauf</Link>}>Körpergewicht</SectionTitle>
          <WeightForm
            today={today}
            latest={latest?.weight_kg ?? null}
            trendText={latestTrend !== null && weights.length >= 3 ? `Trend ${formatNumberDe(latestTrend, 1)} kg` : null}
          />
        </Card>

        {/* Hinweis */}
        <Card className="flex gap-3">
          <Lightbulb className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
          <div>
            <p className="text-[15px]">{insight.text}</p>
            <p className="mt-1 text-xs text-muted">Grundlage: {insight.basis}</p>
            {trainedProteinGap ? (
              <>
                <p className="mt-3 text-[15px]">
                  Du hast heute trainiert und bist noch {formatNumberDe(trainedProteinGap)} g unter deinem Proteinziel.
                </p>
                <p className="mt-1 text-xs text-muted">Grundlage: heutiges Training und deine Einträge bis jetzt (Beobachtung, keine Bewertung).</p>
              </>
            ) : null}
          </div>
        </Card>
      </div>
    </>
  );
}

function MacroRow({ label, value, target, unit, missing }: { label: string; value: number; target: number; unit: string; missing: number }) {
  const rest = target - value;
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between text-sm">
        <span className="font-medium">{label}</span>
        <span className="tabular text-muted">
          <span className="text-text">{formatNumberDe(value)}</span> / {formatNumberDe(target)} {unit}
          {rest >= 0 ? ` · noch ${formatNumberDe(rest)}` : ` · ${formatNumberDe(-rest)} über Ziel`}
        </span>
      </div>
      <ProgressBar value={value} max={target} label={label} />
      {missing > 0 ? <p className="mt-1 text-xs text-warning">{missing} Einträge ohne Angabe – Summe unvollständig.</p> : null}
    </div>
  );
}

export default function TodayPage({ searchParams }: PageProps<"/today">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <TodayContent searchParams={searchParams} />
    </Suspense>
  );
}
