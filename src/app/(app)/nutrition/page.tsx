import { FreshOnReturn } from "@/components/layout/fresh-on-return";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { BookOpen } from "lucide-react";
import Link from "next/link";
import { PageHeader, PageSkeleton } from "@/components/layout/page";
import { Card, SectionTitle } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { DiaryDayFromUrl } from "@/components/nutrition/diary-day-url";
import { UrlVariant } from "@/components/layout/url-variant";
import { cacheLife } from "next/cache";
import { TAB_CACHE } from "@/lib/tab-cache";
import { TargetForm } from "@/components/nutrition/target-form";
import { addDays, formatNumberDe, todayInZone } from "@/lib/dates";
import { requireUserInPrivateCache } from "@/server/auth";
import { early } from "@/server/parallel";
import { getDiaryEntries, getRecentEntries } from "@/server/food-queries";
import { getCurrentNutritionTarget, getProfile } from "@/server/queries";
import { adaptiveSuggestion, type AdaptiveSuggestion } from "@/server/adaptive";
import { getEntitlement, hasFeature } from "@/server/entitlements";
import { mealScanAvailability } from "@/server/meal-scan/service";
import { AdaptiveAcceptedNote, AdaptiveProposalCard } from "@/components/nutrition/adaptive-card";

export const metadata = { title: "Ernährung" };

interface Explanation {
  bmr?: number;
  bmrMethod?: string;
  dailyLifeFactor?: number;
  dailyLifeSource?: string;
  trainingKcalPerDay?: number;
  tdee?: number;
  dailyAdjustment?: number;
  plannedWeeklyChangeKg?: number;
  notes?: string[];
  proteinPerKg?: number;
  referenceWeightKg?: number;
  adaptive?: { estimatedTdee?: number; previousKcal?: number; acceptedOn?: string; avgIntakeKcal?: number; loggedDays?: number; windowDays?: number };
}

const dayFmt = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

/** Tagebuch eines Tages. Ohne `requestedDate`: heute. Zwischengespeichert, siehe FreshOnReturn. */
async function NutritionContent({ requestedDate }: { requestedDate: string | null }) {
  "use cache: private";
  cacheLife(TAB_CACHE);
  const { supabase, userId } = await requireUserInPrivateCache();
  const recentP = early(getRecentEntries(supabase, userId));
  const weightP = early(Promise.resolve(supabase.from("weight_logs").select("weight_kg").eq("user_id", userId).order("measured_on", { ascending: false }).limit(1).maybeSingle()));
  const entitlementP = early(getEntitlement(supabase, userId));
  const photoP = early(mealScanAvailability(supabase, userId));
  const profile = await getProfile(supabase, userId);
  if (!profile?.onboarding_completed_at) redirect("/onboarding");
  const today = todayInZone(profile.timezone);
  const date = requestedDate ?? today;
  const prev = addDays(date, -1);
  const targetP = early(getCurrentNutritionTarget(supabase, userId, date));
  // Vorschlag zum Kalorienziel lädt parallel zum Tagebuch statt danach.
  const adaptiveP: Promise<AdaptiveSuggestion | null> =
    date === today
      ? early(entitlementP.then((e) => (hasFeature(e, "adaptive_nutrition") ? adaptiveSuggestion(supabase, userId, profile, targetP, today) : null)))
      : Promise.resolve(null);
  const [target, entries, recent, weight, adaptiveRaw, photoStatus] = await Promise.all([targetP, getDiaryEntries(supabase, userId, prev, date), recentP, weightP, adaptiveP, photoP]);
  const x = (target?.explanation ?? {}) as Explanation;
  const adaptive: AdaptiveSuggestion | null = target ? adaptiveRaw : null;
  const acceptedToday = target?.method === "adaptive" && x.adaptive?.acceptedOn === today && typeof x.adaptive.previousKcal === "number";
  const rel = date === today ? "Heute" : date === addDays(today, -1) ? "Gestern" : date === addDays(today, 1) ? "Morgen" : null;
  const dayLabel = `${rel ? `${rel}, ` : ""}${dayFmt.format(new Date(`${date}T00:00:00Z`))}`;

  return (
    <>
      <FreshOnReturn renderedAt={new Date().toISOString()} />
      <DiaryDayFromUrl
        key={date}
        date={date}
        dayLabel={dayLabel}
        prevDate={prev}
        nextDate={addDays(date, 1)}
        entries={entries.filter((e) => e.date === date)}
        yesterday={entries.filter((e) => e.date === prev)}
        recent={recent}
        photoStatus={photoStatus}
        target={target ? { kcal: target.kcal, proteinG: target.protein_g, carbsG: target.carbs_g, fatG: target.fat_g } : null}
      />
      {!target ? (
        <Card className="mt-4">
          <p className="text-sm text-muted">Noch kein Kalorienziel festgelegt. Einträge werden trotzdem gezählt.</p>
        </Card>
      ) : (
        <div className="mt-4 space-y-4">
          {acceptedToday ? <AdaptiveAcceptedNote previousKcal={x.adaptive!.previousKcal!} kcal={target.kcal} /> : null}
          {adaptive?.kind === "suggest" ? (
            <AdaptiveProposalCard
              p={{
                currentKcal: target.kcal,
                suggestedKcal: adaptive.result.suggestedTargetKcal!,
                change: adaptive.result.change!,
                estimatedTdee: adaptive.result.estimatedTdee!,
                priorTdee: adaptive.priorTdee,
                avgIntakeKcal: adaptive.result.avgIntakeKcal!,
                trendKgPerWeek: adaptive.result.trendChangeKgPerWeek!,
                loggedDays: adaptive.result.loggedDays,
                windowDays: adaptive.result.windowDays,
                weighIns: adaptive.result.weighIns,
                proteinG: adaptive.macros.proteinG,
                carbsG: adaptive.macros.carbsG,
                fatG: adaptive.macros.fatG,
                limits: adaptive.result.limits,
              }}
            />
          ) : null}
          {/* Ein Block fürs Ziel: Herleitung und eigenes Ziel sind eingeklappt, Warnhinweise bleiben sichtbar. */}
          <Card aria-labelledby="target-title">
            <SectionTitle>
              <span id="target-title">Dein Kalorienziel</span>
            </SectionTitle>
            <p className="text-sm tabular">
              <span className="font-semibold">{formatNumberDe(target.kcal)} kcal</span>
              <span className="text-muted">
                {" "}
                · Protein {formatNumberDe(target.protein_g)} g ·{" "}
                {target.method === "manual" ? "selbst festgelegt" : target.method === "adaptive" ? "an deine Daten angepasst" : "berechnet"}
              </span>
            </p>
            {x.notes?.length ? (
              <div className="mt-3 space-y-2">
                {x.notes.map((n) => (
                  <Notice key={n} tone="warning">
                    {n}
                  </Notice>
                ))}
              </div>
            ) : null}
            <details className="group mt-3 border-t border-border pt-1">
              <summary className="flex min-h-11 cursor-pointer items-center text-[15px] font-medium text-primary">Wie wird mein Ziel berechnet?</summary>
              <dl className="divide-y divide-border text-sm">
                {x.bmr ? <Line k={`Grundumsatz (${x.bmrMethod === "katch_mcardle" ? "Katch-McArdle, aus Körperfett" : "Mifflin-St Jeor"})`} v={`${formatNumberDe(x.bmr)} kcal`} /> : null}
                {x.dailyLifeFactor ? <Line k={`Alltagsaktivität (${x.dailyLifeSource === "steps" ? "aus Schrittzahl" : "Selbsteinschätzung"})`} v={`× ${formatNumberDe(x.dailyLifeFactor, 2)}`} /> : null}
                {x.trainingKcalPerDay !== undefined ? <Line k="Training (Durchschnitt pro Tag)" v={`+ ${formatNumberDe(x.trainingKcalPerDay)} kcal`} /> : null}
                {x.tdee ? <Line k={x.adaptive?.estimatedTdee ? "Gesamtbedarf laut Formel" : "Geschätzter Gesamtbedarf"} v={`${formatNumberDe(x.tdee)} kcal`} strong={!x.adaptive?.estimatedTdee} /> : null}
                {x.adaptive?.estimatedTdee ? <Line k="Verbrauch aus deinen Daten" v={`${formatNumberDe(x.adaptive.estimatedTdee)} kcal`} strong /> : null}
                {x.dailyAdjustment !== undefined ? (
                  <Line k="Anpassung für dein Ziel" v={`${x.dailyAdjustment > 0 ? "+" : x.dailyAdjustment < 0 ? "−" : "±"} ${formatNumberDe(Math.abs(x.dailyAdjustment))} kcal`} />
                ) : null}
                <Line k={target.method === "manual" ? "Kalorienziel (selbst festgelegt)" : "Kalorienziel"} v={`${formatNumberDe(target.kcal)} kcal`} strong />
              </dl>
              {x.proteinPerKg ? (
                <p className="mt-3 text-[13px] text-muted">
                  Protein: {formatNumberDe(x.proteinPerKg, 1)} g pro kg {x.referenceWeightKg ? `(Bezugsgewicht ${formatNumberDe(x.referenceWeightKg, 1)} kg)` : ""}. Fett mindestens 25 % der Energie, der Rest Kohlenhydrate.
                </p>
              ) : null}
              <p className="mt-3 text-[13px] text-muted">
                Formeln liefern nur einen Startwert. Mit mindestens zwei Wochen Gewichts- und Ernährungsdaten schätzt Spotter deinen tatsächlichen Verbrauch und schlägt Anpassungen vor, die du bestätigen musst.
              </p>
              <AdaptiveStatusLine s={adaptive} />
              {target.water_ml || target.fiber_g ? (
                <p className="mt-2 text-[13px] text-muted">
                  {target.fiber_g ? `Ballaststoffe: etwa ${target.fiber_g} g pro Tag. ` : ""}
                  {target.water_ml ? `Wasser als Orientierung: etwa ${formatNumberDe(target.water_ml / 1000, 1)} Liter pro Tag.` : ""}
                </p>
              ) : null}
            </details>
            <details className="border-t border-border pt-1">
              <summary className="flex min-h-11 cursor-pointer items-center text-[15px] font-medium text-primary">Ziel selbst festlegen</summary>
              <p className="mb-3 text-[13px] text-muted">
                {target.method === "manual" ? "Dein aktuelles Ziel hast du selbst festgelegt." : "Dein aktuelles Ziel ist berechnet."} Ein neues Ziel gilt ab heute; Sicherheitsgrenzen werden geprüft.
              </p>
              <TargetForm
                current={{ kcal: target.kcal, proteinG: target.protein_g, fatG: target.fat_g }}
                weightKg={weight.data?.weight_kg ? Number(weight.data.weight_kg) : null}
                bmr={typeof x.bmr === "number" ? x.bmr : null}
              />
            </details>
          </Card>
        </div>
      )}
    </>
  );
}

function AdaptiveStatusLine({ s }: { s: AdaptiveSuggestion | null }) {
  if (!s || s.kind === "suggest") return null;
  if (s.kind === "not_applicable") {
    return s.reason === "Selbst festgelegtes Ziel." ? <p className="mt-2 text-[13px] text-muted">Automatische Anpassung: aus, weil du dein Ziel selbst festgelegt hast.</p> : null;
  }
  if (s.kind === "fits") {
    return (
      <p className="mt-2 text-[13px] text-muted">
        Automatische Prüfung: Dein Ziel passt zu deinen Daten der letzten {s.result.windowDays} Tage (Verbrauch etwa {formatNumberDe(s.result.estimatedTdee!)} kcal, Abweichung unter 100 kcal).
      </p>
    );
  }
  if (s.kind === "wait") return <p className="mt-2 text-[13px] text-muted">Automatische Anpassung: {s.reason}</p>;
  return (
    <div className="mt-2 text-[13px] text-muted">
      <p>Automatische Anpassung: noch nicht genug Daten.</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">
        {s.result.reasons.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      <p className="mt-1">Tage mit weniger als 60 % deines Ziels oder mit Einträgen ohne Kalorienangabe zählen als unvollständig.</p>
    </div>
  );
}

function Line({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-4 py-2.5">
      <dt className="text-muted">{k}</dt>
      <dd className={strong ? "font-semibold tabular" : "tabular"}>{v}</dd>
    </div>
  );
}

/** Anderer Tag über `?date=` (ungültiges Datum: heute). */
async function NutritionForUrl({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { date } = await searchParams;
  return <NutritionContent requestedDate={isDate(date) ? date : null} />;
}

export default function NutritionPage({ searchParams }: PageProps<"/nutrition">) {
  return (
    <>
      <PageHeader
        title="Ernährung"
        action={
          <Link href="/nutrition/recipes" aria-label="Rezepte und Mahlzeiten" className="grid h-10 w-10 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-text">
            <BookOpen className="h-5 w-5" />
          </Link>
        }
      />
      <UrlVariant
        keys={["date"]}
        standard={
          <Suspense fallback={<PageSkeleton withTitle={false} />}>
            <NutritionContent requestedDate={null} />
          </Suspense>
        }
        url={
          <Suspense fallback={<PageSkeleton withTitle={false} />}>
            <NutritionForUrl searchParams={searchParams} />
          </Suspense>
        }
      />
    </>
  );
}
