import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { exerciseLookup, getCustomExercises } from "@/server/custom-exercises";
import { workoutsCsv, type WorkoutCsvRow } from "@/lib/domain/workout/csv";

/** Abgeschlossene Trainings je Abfrage (verschachtelte Übungen/Sätze kommen mit). */
const PAGE = 200;
/** Obergrenze, damit der Export nicht unbegrenzt läuft (entspricht vielen Jahren Training). */
const MAX_SESSIONS = 5000;

interface SessionRow {
  name: string;
  status: string | null;
  started_at: string | null;
  is_deload: boolean;
  workout_exercises: {
    exercise_id: string;
    position: number;
    deleted_at: string | null;
    workout_sets: { set_type: string; weight_kg: number | string | null; reps: number | null; rir: number | string | null; duration_seconds: number | null; completed_at: string | null; deleted_at: string | null; position: number }[];
  }[];
}

const toNum = (v: number | string | null) => (v === null ? null : Number(v));

/** Trainingsverlauf als CSV: eine Zeile je erledigtem Satz, neueste Trainings zuerst. */
export async function GET() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const [{ data: profile }, custom] = await Promise.all([
    supabase.from("profiles").select("timezone").eq("id", userId).maybeSingle(),
    getCustomExercises(supabase, userId),
  ]);
  const timeZone = (profile?.timezone as string | null) ?? "Europe/Berlin";
  const lookup = exerciseLookup(custom);
  const dateFmt = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone });
  const timeFmt = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", timeZone });

  const rows: WorkoutCsvRow[] = [];
  for (let from = 0; from < MAX_SESSIONS; from += PAGE) {
    const { data, error } = await supabase
      .from("workout_sessions")
      .select("name, status, started_at, is_deload, workout_exercises(exercise_id, position, deleted_at, workout_sets(set_type, weight_kg, reps, rir, duration_seconds, completed_at, deleted_at, position))")
      .eq("user_id", userId)
      .not("finalized_at", "is", null)
      .order("started_at", { ascending: false })
      .range(from, from + PAGE - 1);
    if (error) {
      console.error("workouts csv export", error);
      return NextResponse.json({ error: "Export fehlgeschlagen. Bitte versuche es erneut." }, { status: 500 });
    }
    const sessions = (data ?? []) as unknown as SessionRow[];
    for (const s of sessions) {
      const started = s.started_at ? new Date(s.started_at) : null;
      const exercises = s.workout_exercises.filter((e) => !e.deleted_at).sort((a, b) => a.position - b.position);
      for (const e of exercises) {
        const sets = e.workout_sets.filter((x) => !x.deleted_at && x.completed_at).sort((a, b) => a.position - b.position);
        sets.forEach((x, i) =>
          rows.push({
            date: started ? dateFmt.format(started) : "",
            time: started ? timeFmt.format(started) : "",
            workout: s.name,
            status: s.status,
            deload: s.is_deload,
            exercise: lookup(e.exercise_id)?.nameDe ?? e.exercise_id,
            setNo: i + 1,
            setType: x.set_type,
            weightKg: toNum(x.weight_kg),
            reps: x.reps,
            durationSeconds: x.duration_seconds,
            rir: toNum(x.rir),
          }),
        );
      }
    }
    if (sessions.length < PAGE) break;
  }

  return new NextResponse(workoutsCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="spotter-trainings-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
