import { FreshOnReturn } from "@/components/layout/fresh-on-return";
import { isEnabled } from "@/config/features";
import { Camera, Plus, ScanBarcode } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ClearOnboardingDraft } from "@/components/onboarding/clear-draft";
import { PageHeader, PageSkeleton } from "@/components/layout/page";
import { PendingShareBanner } from "@/components/import/plan-library";
import { WeightForm } from "@/components/progress/weight-form";
import { Card, SectionTitle } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress";
import { TodayHero } from "@/components/workout/today-hero";
import { weightInsight } from "@/lib/domain/insights";
import { weightTrend } from "@/lib/domain/nutrition/adaptive";
import { countDe, addDays, formatNumberDe, todayInZone, WEEKDAY_LONG_DE, weekdayInZone, weekStart } from "@/lib/dates";
import { requireUserInPrivateCache } from "@/server/auth";
import { cacheLife } from "next/cache";
import { TAB_CACHE } from "@/lib/tab-cache";
import { WhenParam } from "@/components/layout/url-variant";
import { early } from "@/server/parallel";
import { exerciseLookup, getCustomExercises } from "@/server/custom-exercises";
import { buildPlanTemplates, freeTemplate, getOpenSessions, getTrainingContext } from "@/server/workout-queries";
import { cn } from "@/lib/cn";
import { QuickRelog } from "@/components/nutrition/quick-relog";
import { suggestSlot } from "@/lib/domain/nutrition/diary";
import { getRecentEntries } from "@/server/food-queries";
import { buttonClass } from "@/components/ui/button";
import { getActivePlan, getCurrentNutritionTarget, getFoodTotals, getProfile, getWeek, getWeightLogs } from "@/server/queries";
import { trainingState } from "@/lib/domain/training/next";
import { daySummary } from "@/lib/domain/training/summary";

export const metadata = { title: "Heute" };

function greeting(timeZone: string): string {
  const h = Number(new Intl.DateTimeFormat("de-DE", { timeZone, hour: "numeric", hour12: false }).format(new Date()));
  if (h < 11) return "Guten Morgen";
  if (h < 18) return "Hallo";
  return "Guten Abend";
}

/** Zwischengespeichert (siehe FreshOnReturn): hängt bewusst nicht von der URL ab. */
async function TodayContent() {
  "use cache: private";
  cacheLife(TAB_CACHE);
  const { supabase, userId } = await requireUserInPrivateCache();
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
    getWeek(supabase, userId, monday, tz),
    openP,
    contextP,
    recentP,
  ]);
  const hour = Number(new Intl.DateTimeFormat("de-DE", { hour: "numeric", hourCycle: "h23", timeZone: tz }).format(new Date()));
  const slot = suggestSlot(hour);

  const days = plan?.version.training_days ?? [];
  // Zentrale Trainingslogik: dieselbe Funktion wie auf der Trainingsseite (Überspringen, Verschieben, Abbruch, Rotation).
  const state = trainingState({
    days,
    overrides,
    monday,
    today,
    sessions,
    lastTrainedDayId: lastPlanDayId,
    dateOf: (iso) => todayInZone(tz, new Date(iso)),
  });
  const dayById = (id: string | null | undefined) => (id ? (days.find((d) => d.id === id) ?? null) : null);
  const nextDay = state.next.kind === "start" ? dayById(state.next.dayId) : null;
  const upcomingDay = state.next.kind === "rest" ? dayById(state.next.upcoming?.dayId) : null;
  const templates = plan && nextDay ? await buildPlanTemplates(supabase, userId, [nextDay], plan.version.id, today, context) : new Map();
  const todaySession = state.trainedToday;
  const progress = state.progress;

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
  // Verknüpfung Training/Ernährung: nur eine Beobachtung aus vorhandenen Daten, ab dem frühen Abend.
  const trainedProteinGap =
    todaySession && target && hour >= 17 && food.entries > 0 && food.missingProtein === 0 && food.proteinG < target.protein_g * 0.7
      ? Math.round(target.protein_g - food.proteinG)
      : null;

  const lookup = exerciseLookup(await customP);
  const dayMeta = (d: (typeof days)[number]) => {
    const sum = daySummary(d.planned_exercises, lookup);
    const names = d.planned_exercises
      .slice(0, 3)
      .map((e) => lookup(e.exercise_id)?.nameDe.replace(/ \(.*\)$/, ""))
      .filter(Boolean)
      .join(", ");
    return `${countDe(sum.exercises, "Übung", "Übungen")}${sum.minutes ? ` · ca. ${sum.minutes} min` : ""}${names ? ` · ${names}` : ""}`;
  };
  const free = freeTemplate(today, context);
  const week = plan ? progress : null;

  // Genau eine Hauptaktion oben: heute trainiert → Ergebnis, sonst nächste Einheit starten, sonst Ruhetag.
  const aborted = state.abortedToday;
  const abortedNote = aborted
    ? `${aborted.is_spontaneous ? "Dein freies Training" : aborted.name} von heute wurde abgebrochen und zählt nicht als erledigt.${
        nextDay && aborted.training_day_id === nextDay.id ? " Die Einheit steht deshalb weiter an." : ""
      }`
    : null;
  const upcomingText = (n: Extract<typeof state.next, { kind: "rest" }>) =>
    upcomingDay && n.upcoming?.slot ? `Nächstes Training: ${upcomingDay.name} am ${WEEKDAY_LONG_DE[n.upcoming.slot.weekday]}.` : null;
  const hero = !plan
    ? {
        eyebrow: "Training",
        title: "Wie möchtest du starten?",
        note: "Lass dir einen Plan erstellen, bau deinen eigenen, übernimm deinen Plan aus Hevy oder Alpha Progression oder trainiere einfach frei.",
        cta: { href: "/onboarding?edit=1", label: "Plan erstellen lassen" },
        secondary: { href: "/training/import", label: "Plan importieren" },
        links: [{ href: "/training/builder", label: "Eigenen Plan bauen" }],
      }
    : todaySession
      ? {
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
        }
      : state.next.kind === "start" && nextDay
        ? {
            eyebrow:
              state.next.reason === "today" ? "Heute geplant" : state.next.reason === "overdue" ? "Noch offen" : state.next.reason === "first" ? "Deine erste Einheit" : "Nächste Einheit",
            title: nextDay.name,
            meta: dayMeta(nextDay),
            href: `/training#${nextDay.id}`,
            template: templates.get(nextDay.id) ?? null,
            startLabel: state.next.reason === "overdue" ? `${nextDay.name} nachholen` : `${nextDay.name} starten`,
            // Flexible Pläne: jede Einheit wählbar (Auswahl auf „Training“).
            links: days.length > 1 ? [{ href: "/training#next-unit", label: "Andere Einheit wählen" }] : undefined,
            note:
              abortedNote ??
              (state.next.reason === "overdue" && state.next.slot
                ? `War für ${WEEKDAY_LONG_DE[state.next.slot.weekday]} geplant. Du kannst es heute nachholen.`
                : state.next.reason === "first"
                  ? "Dein Plan ist bereit. Du kannst sofort loslegen, die Wochentage sind nur ein Vorschlag."
                  : null),
          }
        : state.next.kind === "rest"
          ? {
              eyebrow: state.next.reason === "week_done" ? "Woche geschafft" : "Ruhetag",
              title: state.next.reason === "week_done" ? "Alle Einheiten erledigt" : "Heute ist Ruhetag",
              links: days.length ? [{ href: "/training#next-unit", label: "Trotzdem trainieren: Einheit wählen" }] : undefined,
              note: [
                abortedNote,
                state.next.reason === "skipped_today" && dayById(state.next.skippedDayId) ? `${dayById(state.next.skippedDayId)!.name} ist diese Woche übersprungen.` : null,
                state.next.reason === "week_done"
                  ? upcomingDay
                    ? `Zusätzlich möglich: ${upcomingDay.name}.`
                    : null
                  : upcomingText(state.next),
              ]
                .filter(Boolean)
                .join(" ") || null,
            }
          : { eyebrow: "Training", title: "Keine Einheit gefunden", note: "Öffne „Training“, um eine Einheit zu wählen." };

  return (
    <>
      <FreshOnReturn renderedAt={new Date().toISOString()} />
      <WhenParam name="welcome" value="1">
        <ClearOnboardingDraft />
      </WhenParam>
      <PageHeader title={`${greeting(tz)}${profile.display_name ? `, ${profile.display_name}` : ""}`} subtitle={`${WEEKDAY_LONG_DE[weekday]}`} />

      <div className="space-y-6">
        <PendingShareBanner />
        <TodayHero {...hero} free={free} open={open} week={week} />

        {strategy.length ? (
          <WhenParam name="welcome" value="1">
          <Card>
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
          </WhenParam>
        ) : null}

        {/* Ernährung: kompakt, Schnellzugriffe direkt erreichbar */}
        <Card>
          <SectionTitle action={<Link href="/nutrition" className="-my-2 inline-flex h-10 items-center text-sm text-muted hover:text-text">Details</Link>}>Ernährung heute</SectionTitle>
          {target ? (
            <div className="space-y-3">
              <MacroRow label="Kalorien" value={food.kcal} target={target.kcal} unit="kcal" missing={food.missingKcal} />
              <MacroRow label="Protein" value={food.proteinG} target={target.protein_g} unit="g" missing={food.missingProtein} />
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
          {trainedProteinGap ? (
            <p className="mt-3 text-[13px] text-muted">
              Du hast heute trainiert und bist noch {formatNumberDe(trainedProteinGap)} g unter deinem Proteinziel (Beobachtung aus deinen Einträgen, keine
              Bewertung).
            </p>
          ) : null}
        </Card>

        {/* Gewicht: Wert, Eingabe und die Einordnung in einem Bereich */}
        <Card id="weight">
          <SectionTitle action={<Link href="/progress" className="-my-2 inline-flex h-10 items-center text-sm text-muted hover:text-text">Verlauf</Link>}>Körpergewicht</SectionTitle>
          <WeightForm
            quiet
            today={today}
            latest={latest?.weight_kg ?? null}
            trendText={latestTrend !== null && weights.length >= 3 ? `Trend ${formatNumberDe(latestTrend, 1)} kg` : null}
          />
          <p className="text-[13px] text-muted">
            {insight.text} <span className="opacity-80">Grundlage: {insight.basis}</span>
          </p>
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
      {missing > 0 ? <p className="mt-1 text-xs text-warning">{countDe(missing, "Eintrag", "Einträge")} ohne Angabe – Summe unvollständig.</p> : null}
    </div>
  );
}

export default function TodayPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <TodayContent />
    </Suspense>
  );
}
