import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageHeader, PageSkeleton } from "@/components/layout/page";
import { Card, SectionTitle } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { ProgressBar } from "@/components/ui/progress";
import { formatNumberDe, todayInZone } from "@/lib/dates";
import { requireUser } from "@/server/auth";
import { getCurrentNutritionTarget, getFoodTotals, getProfile } from "@/server/queries";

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
}

async function NutritionContent() {
  const { supabase, userId } = await requireUser();
  const profile = await getProfile(supabase, userId);
  if (!profile?.onboarding_completed_at) redirect("/onboarding");
  const today = todayInZone(profile.timezone);
  const [target, food] = await Promise.all([getCurrentNutritionTarget(supabase, userId, today), getFoodTotals(supabase, userId, today)]);
  const x = (target?.explanation ?? {}) as Explanation;

  return (
    <>
      <PageHeader title="Ernährung" />
      {!target ? (
        <Card>
          <p className="text-sm text-muted">Noch kein Kalorienziel festgelegt.</p>
        </Card>
      ) : (
        <div className="space-y-4">
          <Card>
            <SectionTitle>Tagesziele</SectionTitle>
            <div className="space-y-4">
              <Row label="Kalorien" value={food.kcal} target={target.kcal} unit="kcal" />
              <Row label="Protein" value={food.proteinG} target={target.protein_g} unit="g" />
              <div className="grid grid-cols-3 gap-3 pt-1 text-center">
                <Stat label="Kohlenhydrate" value={`${target.carbs_g} g`} />
                <Stat label="Fett" value={`${target.fat_g} g`} />
                <Stat label="Ballaststoffe" value={target.fiber_g ? `${target.fiber_g} g` : "–"} />
              </div>
              {target.water_ml ? <p className="text-sm text-muted">Wasser als Orientierung: etwa {formatNumberDe(target.water_ml / 1000, 1)} Liter pro Tag.</p> : null}
            </div>
          </Card>

          <Card>
            <SectionTitle>So entsteht dein Kalorienziel</SectionTitle>
            <dl className="divide-y divide-border text-sm">
              {x.bmr ? <Line k={`Grundumsatz (${x.bmrMethod === "katch_mcardle" ? "Katch-McArdle, aus Körperfett" : "Mifflin-St Jeor"})`} v={`${formatNumberDe(x.bmr)} kcal`} /> : null}
              {x.dailyLifeFactor ? <Line k={`Alltagsaktivität (${x.dailyLifeSource === "steps" ? "aus Schrittzahl" : "Selbsteinschätzung"})`} v={`× ${formatNumberDe(x.dailyLifeFactor, 2)}`} /> : null}
              {x.trainingKcalPerDay !== undefined ? <Line k="Training (Durchschnitt pro Tag)" v={`+ ${formatNumberDe(x.trainingKcalPerDay)} kcal`} /> : null}
              {x.tdee ? <Line k="Geschätzter Gesamtbedarf" v={`${formatNumberDe(x.tdee)} kcal`} strong /> : null}
              {x.dailyAdjustment !== undefined ? (
                <Line k="Anpassung für dein Ziel" v={`${x.dailyAdjustment > 0 ? "+" : x.dailyAdjustment < 0 ? "−" : "±"} ${formatNumberDe(Math.abs(x.dailyAdjustment))} kcal`} />
              ) : null}
              <Line k="Kalorienziel" v={`${formatNumberDe(target.kcal)} kcal`} strong />
            </dl>
            {x.proteinPerKg ? (
              <p className="mt-3 text-[13px] text-muted">
                Protein: {formatNumberDe(x.proteinPerKg, 1)} g pro kg {x.referenceWeightKg ? `(Bezugsgewicht ${formatNumberDe(x.referenceWeightKg, 1)} kg)` : ""}. Fett mindestens 25 % der Energie, der Rest Kohlenhydrate.
              </p>
            ) : null}
            {x.notes?.length ? (
              <div className="mt-3 space-y-2">
                {x.notes.map((n) => (
                  <Notice key={n} tone="warning">
                    {n}
                  </Notice>
                ))}
              </div>
            ) : null}
            <p className="mt-3 text-[13px] text-muted">
              Formeln liefern nur einen Startwert. Sobald etwa zwei Wochen Gewichts- und Ernährungsdaten vorliegen, schätzt Spotter deinen tatsächlichen Bedarf und schlägt Anpassungen vor, die du bestätigen musst.
            </p>
          </Card>

          <p className="px-1 text-[13px] text-muted">Das Ernährungstagebuch mit Lebensmittelsuche und Barcode-Scanner ist in Entwicklung.</p>
        </div>
      )}
    </>
  );
}

function Row({ label, value, target, unit }: { label: string; value: number; target: number; unit: string }) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between text-sm">
        <span className="font-medium">{label}</span>
        <span className="tabular text-muted">
          <span className="text-text">{formatNumberDe(value)}</span> / {formatNumberDe(target)} {unit}
        </span>
      </div>
      <ProgressBar value={value} max={target} label={label} />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-surface-2 px-2 py-3">
      <p className="text-base font-semibold tabular">{value}</p>
      <p className="text-[12px] text-muted">{label}</p>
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

export default function NutritionPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NutritionContent />
    </Suspense>
  );
}
