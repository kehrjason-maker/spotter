import type { Exercise } from "@/lib/domain/exercises/types";
import { planFacts, planFactsLine } from "@/lib/domain/training/plan-info";
import { daySummary } from "@/lib/domain/training/summary";
import type { ActivePlan } from "@/server/queries";

export const SOURCE_LABELS: Record<string, string> = {
  generated: "Von Spotter erstellt",
  manual: "Eigener Plan",
  imported: "Importiert",
  shared: "Geteilt erhalten",
  coach: "Coach",
};

const dateFmt = (iso: string, timeZone: string) => new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone }).format(new Date(iso));

/** Eckdaten eines Plans für Liste und Vorschau (eine Quelle für beide Ansichten). */
export function planCardData(plan: ActivePlan, lookup: (id: string) => Exercise | undefined, timeZone: string) {
  const days = plan.version.training_days;
  const summaries = days.map((d) => daySummary(d.planned_exercises, lookup));
  const facts = planFacts({
    split: plan.version.split,
    generatorInput: plan.version.generator_input,
    days: days.map((d) => ({ name: d.name, weekday: d.weekday, exercises: d.planned_exercises })),
    summaries,
  });
  const edited = plan.version.version > 1 && plan.updated_at ? `geändert ${dateFmt(plan.updated_at, timeZone)}` : null;
  return {
    facts,
    line: planFactsLine(facts),
    summaries,
    dates: [`erstellt ${dateFmt(plan.created_at, timeZone)}`, edited].filter(Boolean).join(" · "),
    source: SOURCE_LABELS[plan.source] ?? plan.source,
  };
}

/** Kompakte Darstellung: Name, Struktur, Ziel · Tage · Dauer, Priorität, Datum. */
export function PlanSummary({ plan, data, extra, nameAs = "p" }: { plan: ActivePlan; data: ReturnType<typeof planCardData>; extra?: string | null; nameAs?: "p" | "h1" }) {
  const Name = nameAs;
  return (
    <div className="min-w-0">
      <Name className={nameAs === "h1" ? "text-[26px] font-semibold leading-tight tracking-tight" : "truncate text-[16px] font-semibold"}>{plan.name}</Name>
      {extra ? <p className="text-[12px] text-muted">{extra}</p> : null}
      <p className="mt-0.5 truncate text-[14px]">{data.facts.structure}</p>
      <p className="text-[13px] text-muted tabular">{data.line}</p>
      {data.facts.priorities.length ? <p className="text-[13px] text-muted">Priorität: {data.facts.priorities.join(", ")}</p> : null}
      <p className="mt-0.5 text-[12px] text-muted">
        {data.source} · {data.dates}
      </p>
    </div>
  );
}
