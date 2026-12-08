import { Suspense } from "react";
import { Wordmark } from "@/components/brand/logo";
import { PageSkeleton } from "@/components/layout/page";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { countDe, WEEKDAY_LONG_DE, formatNumberDe } from "@/lib/dates";
import { getExercise } from "@/lib/domain/exercises/catalog";
import { SHARE_TOKEN_RE } from "@/lib/domain/import/links";
import { spotterPlanSchema } from "@/lib/domain/import/spotter-format";
import { MUSCLE_LABELS_DE } from "@/lib/domain/muscles";
import { groupLabels } from "@/lib/domain/training/supersets";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Geteilter Trainingsplan", robots: { index: false, follow: false } };

async function SharedPlan({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const supabase = await createClient();
  const [{ data: claims }, shared] = await Promise.all([
    supabase.auth.getClaims(),
    SHARE_TOKEN_RE.test(token) ? supabase.rpc("get_shared_plan", { p_token: token }) : Promise.resolve({ data: null }),
  ]);
  const loggedIn = Boolean(claims?.claims?.sub);
  const parsed = shared.data ? spotterPlanSchema.safeParse((shared.data as { snapshot: unknown }).snapshot) : null;
  if (!parsed?.success)
    return (
      <Card className="space-y-3">
        <h1 className="text-xl font-semibold">Freigabe nicht verfügbar</h1>
        <p className="text-[15px] text-muted">Dieser Link ist ungültig oder wurde von der Person, die ihn geteilt hat, widerrufen.</p>
        <ButtonLink href={loggedIn ? "/training" : "/welcome"} variant="secondary">
          Zu Spotter
        </ButtonLink>
      </Card>
    );
  const plan = parsed.data;
  const exercises = plan.days.reduce((s, d) => s + d.exercises.length, 0);
  const sets = plan.days.reduce((s, d) => s + d.exercises.reduce((x, e) => x + e.sets, 0), 0);
  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm text-muted">Geteilter Trainingsplan</p>
        <h1 className="text-[26px] font-semibold tracking-tight">{plan.name}</h1>
        <p className="mt-1 text-sm text-muted tabular">
          {countDe(plan.days.length, "Trainingstag", "Trainingstage")} · {countDe(exercises, "Übung", "Übungen")} · {countDe(sets, "Satz", "Sätze")} pro Woche
        </p>
      </div>
      <Notice>Die Freigabe enthält nur den Trainingsplan, keine Trainingsgewichte, Körperdaten oder Trainingsverläufe.</Notice>
      {plan.days.map((d, di) => {
        const labels = groupLabels(d.exercises);
        return (
          <Card key={di} aria-label={d.name || `Tag ${di + 1}`}>
            <h2 className="text-lg font-semibold">
              {d.name || `Tag ${di + 1}`}
              {d.weekday !== null ? <span className="ml-2 text-sm font-normal text-muted">{WEEKDAY_LONG_DE[d.weekday]}</span> : null}
            </h2>
            <ol className="mt-2 divide-y divide-border">
              {d.exercises.map((e, ei) => {
                const ex = getExercise(e.exerciseId);
                return (
                  <li key={ei} className="py-2.5">
                    <p className="text-[15px] font-medium">
                      {labels[ei] ? <span className="mr-1.5 rounded bg-primary-soft px-1 text-[12px] text-primary">{labels[ei]}</span> : null}
                      {ex?.nameDe ?? e.name ?? "Unbekannte Übung"}
                    </p>
                    <p className="text-[13px] text-muted tabular">
                      {e.sets} × {e.repMin === e.repMax ? e.repMin : `${e.repMin}–${e.repMax}`} Wdh.
                      {e.targetRir !== null ? ` · RIR ${formatNumberDe(e.targetRir, Number.isInteger(e.targetRir) ? 0 : 1)}` : ""} · Pause {e.restSeconds} s
                      {ex ? ` · ${ex.primary.map((m) => MUSCLE_LABELS_DE[m]).join(", ")}` : ""}
                    </p>
                    {e.notes ? <p className="mt-0.5 text-[13px] text-muted">{e.notes}</p> : null}
                  </li>
                );
              })}
            </ol>
          </Card>
        );
      })}
      <div className="space-y-2 pb-6">
        <ButtonLink href={`/share/plan/${token}/import`} size="lg" prefetch={false}>
          {loggedIn ? "In Spotter importieren" : "Kostenlos registrieren und importieren"}
        </ButtonLink>
        {!loggedIn ? (
          <ButtonLink href={`/share/plan/${token}/import?login=1`} size="lg" variant="ghost" prefetch={false}>
            Ich habe bereits ein Konto
          </ButtonLink>
        ) : null}
        <p className="text-center text-xs text-muted">Vor dem Speichern siehst du eine Vorschau. Dein aktiver Plan wird nur ersetzt, wenn du das ausdrücklich wählst.</p>
      </div>
    </div>
  );
}

export default function SharePage({ params }: PageProps<"/share/plan/[token]">) {
  return (
    <main className="pt-safe mx-auto min-h-dvh max-w-lg px-4">
      <div className="py-4">
        <Wordmark className="text-lg" />
      </div>
      <Suspense fallback={<PageSkeleton />}>
        <SharedPlan params={params} />
      </Suspense>
    </main>
  );
}
