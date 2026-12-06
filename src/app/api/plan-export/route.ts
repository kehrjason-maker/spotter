import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getExercise } from "@/lib/domain/exercises/catalog";
import { toSpotterPlan, type PlanRowLike } from "@/lib/domain/import/spotter-format";
import { createClient } from "@/lib/supabase/server";

/** Eigenen Plan als Spotter-Plandatei herunterladen (ohne Gewichte und Trainingsdaten, mit eigenen Notizen). */
export async function GET(request: NextRequest) {
  const planId = z.uuid().safeParse(request.nextUrl.searchParams.get("plan"));
  if (!planId.success) return NextResponse.json({ error: "invalid" }, { status: 400 });
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { data: plan } = await supabase.from("training_plans").select("id, name, current_version").eq("id", planId.data).maybeSingle();
  if (!plan) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const { data: version } = await supabase
    .from("training_plan_versions")
    .select("training_days(position, name, weekday, planned_exercises(position, exercise_id, sets, rep_min, rep_max, target_rir, rest_seconds, warmup_sets, superset_group, notes))")
    .eq("plan_id", plan.id)
    .eq("version", plan.current_version)
    .single();
  const days = ((version?.training_days ?? []) as (PlanRowLike & { position: number; planned_exercises: (PlanRowLike["planned_exercises"][number] & { position: number })[] })[])
    .sort((a, b) => a.position - b.position)
    .map((d) => ({ ...d, planned_exercises: [...d.planned_exercises].sort((a, b) => a.position - b.position) }));
  const file = toSpotterPlan(plan.name, days, { includeNotes: true, names: (id) => getExercise(id)?.nameDe });
  const filename = `spotter-plan-${plan.name.replace(/[^a-z0-9äöüß_-]+/gi, "-").slice(0, 40) || "export"}.json`;
  return new NextResponse(JSON.stringify(file, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "cache-control": "no-store",
    },
  });
}
