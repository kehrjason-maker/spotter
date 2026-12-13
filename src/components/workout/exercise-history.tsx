import { Card, SectionTitle } from "@/components/ui/card";
import { formatNumberDe } from "@/lib/dates";
import { getProfile } from "@/server/queries";
import { loadModeOf } from "@/lib/domain/exercises/catalog";
import { estimateOneRepMax } from "@/lib/domain/progression/engine";
import { describeSet } from "@/lib/domain/workout/sets";
import { currentUser } from "@/server/auth";
import { getExerciseHistory } from "@/server/workout-queries";
import { ExerciseProgressChart, type ProgressMetric } from "./exercise-progress-chart";


/** Persönlicher Verlauf einer Übung (nur ausgewertete Trainings, nur erledigte Arbeitssätze). */
export async function ExerciseHistory({ exerciseId }: { exerciseId: string }) {
  const user = await currentUser();
  if (!user) return null;
  const mode = loadModeOf(exerciseId);
  const [history, profile] = await Promise.all([
    getExerciseHistory(user.supabase, user.userId, [exerciseId], { maxSessions: 30 }),
    getProfile(user.supabase, user.userId),
  ]);
  const sessions = history.get(exerciseId) ?? [];
  // Datum in der Zeitzone des Nutzers (der Server läuft in UTC).
  const dateFmt = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "short", year: "2-digit", timeZone: profile?.timezone ?? "Europe/Berlin" });
  if (!sessions.length) {
    return (
      <Card>
        <SectionTitle>Dein Verlauf</SectionTitle>
        <p className="text-sm text-muted">Du hast diese Übung noch nicht trainiert.</p>
      </Card>
    );
  }
    // Gleiche Berechnung wie die Rekorderkennung (Gewicht × Wdh., ohne subjektive RIR-Angabe).
  const withE1rm = sessions.map((s) => ({
    ...s,
    e1rm: s.sets.reduce<number | null>((m, x) => {
      const e = estimateOneRepMax(x.weightKg, x.reps);
      return e !== null && (m === null || e > m) ? e : m;
    }, null),
  }));
  const bodyweight = sessions.every((s) => s.rawSets.every((x) => !x.weightKg));
  const metrics: ProgressMetric[] =
    mode === "time" ? ["duration"] : mode === "assisted" ? (bodyweight ? ["reps"] : ["reps", "assist"]) : bodyweight ? ["reps"] : ["e1rm", "topWeight", "volume"];
  const chart = [...withE1rm].reverse().map((s) => ({
    date: s.date,
    e1rm: s.e1rm,
    topWeight: s.rawSets.reduce<number | null>((m, x) => (x.weightKg && (m === null || x.weightKg > m) ? x.weightKg : m), null),
    volume: Math.round(s.rawSets.reduce((n, x) => n + (x.weightKg ?? 0) * x.reps, 0)),
    reps: s.rawSets.reduce((n, x) => n + x.reps, 0),
    duration: s.rawSets.reduce<number | null>((m, x) => (x.durationSeconds && (m === null || x.durationSeconds > m) ? x.durationSeconds : m), null),
    assist: s.rawSets.reduce<number | null>((m, x) => (x.weightKg !== null && (m === null || x.weightKg < m) ? x.weightKg : m), null),
  }));
  const best = mode !== "load" ? null : withE1rm.reduce<number | null>((m, s) => (s.e1rm !== null && (m === null || s.e1rm > m) ? s.e1rm : m), null);
  return (
    <Card>
      <SectionTitle>Dein Verlauf</SectionTitle>
      {best !== null ? (
        <p className="mb-3 text-sm text-muted">
          Bestes geschätztes 1RM: <span className="font-semibold text-text tabular">{formatNumberDe(best, 1)} kg</span> (Epley-Schätzung aus Sätzen bis 15 Wdh.)
        </p>
      ) : null}
      <ExerciseProgressChart data={chart} metrics={metrics} />
      <p className="mt-4 mb-1 text-[13px] font-semibold uppercase tracking-wide text-muted">Letzte Einheiten</p>
      <ul className="divide-y divide-border">
        {withE1rm.slice(0, 10).map((s) => (
          <li key={s.sessionId} className="flex items-baseline gap-3 py-2 text-sm">
            <span className="w-20 shrink-0 text-muted tabular">{dateFmt.format(new Date(s.date))}</span>
            <span className="flex-1 tabular">
              {s.rawSets.map((x) => describeSet(x, mode)).join(" · ")}
            </span>
            {mode === "load" && s.e1rm !== null ? <span className="shrink-0 text-muted tabular">{formatNumberDe(s.e1rm, 1)}</span> : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}
