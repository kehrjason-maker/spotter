import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageHeader, PageSkeleton } from "@/components/layout/page";
import { Card, SectionTitle } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { TargetForm } from "@/components/nutrition/target-form";
import { GoalSettings } from "@/components/nutrition/goal-settings";
import { formatNumberDe, todayInZone } from "@/lib/dates";
import { requireUser } from "@/server/auth";
import { getCurrentNutritionTarget, getProfile } from "@/server/queries";
import { adaptiveSuggestion, type AdaptiveSuggestion } from "@/server/adaptive";
import { getEntitlement, hasFeature } from "@/server/entitlements";
import { getNutritionSettings } from "@/server/nutrition-day";

export const metadata = { title: "Ziele und Einstellungen" };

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


/** Tagesziel (Herleitung, ändern) und Einstellungen des Ernährungsbereichs. */
async function GoalsContent() {
  const { supabase, userId } = await requireUser();
  const profile = await getProfile(supabase, userId);
  if (!profile?.onboarding_completed_at) redirect("/onboarding");
  const today = todayInZone(profile.timezone);
  const targetP = getCurrentNutritionTarget(supabase, userId, today);
  const [target, settings, weight, entitlement] = await Promise.all([
    targetP,
    getNutritionSettings(supabase, userId),
    supabase.from("weight_logs").select("weight_kg").eq("user_id", userId).order("measured_on", { ascending: false }).limit(1).maybeSingle(),
    getEntitlement(supabase, userId),
  ]);
  const adaptive: AdaptiveSuggestion | null = target && hasFeature(entitlement, "adaptive_nutrition") ? await adaptiveSuggestion(supabase, userId, profile, targetP, today) : null;
  const x = (target?.explanation ?? {}) as Explanation;
  return (
    <div className="space-y-4">
      {!target ? (
        <Card>
          <p className="text-sm text-muted">Kein Kalorienziel festgelegt. Ohne Ziel zeigt Spotter nur, was du gegessen hast.</p>
        </Card>
      ) : (
        <>
          {/* Ein Block fürs Ziel: Herleitung und eigenes Ziel sind eingeklappt, Warnhinweise bleiben sichtbar. */}
          <Card aria-labelledby="target-title">
            <SectionTitle>
              <span id="target-title">Tagesziel</span>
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
              <summary className="flex min-h-11 cursor-pointer items-center text-[15px] font-medium text-primary">Berechnung</summary>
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
              <summary className="flex min-h-11 cursor-pointer items-center text-[15px] font-medium text-primary">Ziel ändern</summary>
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
        </>
      )}
      <GoalSettings initial={settings} dayKcal={target?.kcal ?? null} />
    </div>
  );
}

function AdaptiveStatusLine({ s }: { s: AdaptiveSuggestion | null }) {
  if (!s || s.kind === "suggest") return null;
  if (s.kind === "not_applicable") {
    return s.reason === "Selbst festgelegtes Ziel." ? <p className="mt-2 text-[13px] text-muted">Manuelles Ziel · Automatik aus</p> : null;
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

export default function GoalsPage() {
  return (
    <>
      <Link href="/nutrition" className="-mb-2 mt-3 inline-flex min-h-11 items-center gap-1 text-sm text-muted hover:text-text">
        <ChevronLeft className="h-4 w-4" /> Ernährung
      </Link>
      <PageHeader title="Ziele und Einstellungen" />
      <Suspense fallback={<PageSkeleton withTitle={false} />}>
        <GoalsContent />
      </Suspense>
    </>
  );
}
