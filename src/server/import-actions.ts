"use server";

import { createHash, randomUUID } from "node:crypto";
import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { parseAlphaProgressionHtml, SourceFormatError } from "@/lib/domain/import/alpha-progression";
import { CsvFormatError, parsePlanCsv } from "@/lib/domain/import/csv";
import { buildDraft, canonicalImport, type ImportDraft } from "@/lib/domain/import/draft";
import { hevyFolderSchema, hevyRoutineSchema, hevyRoutinesToPlan, type HevyRoutine } from "@/lib/domain/import/hevy";
import { JsonFormatError, parsePlanJson } from "@/lib/domain/import/json";
import { detectLink, LINK_APP_LABELS_DE } from "@/lib/domain/import/links";
import { spotterPlanSchema, spotterPlanToImported } from "@/lib/domain/import/spotter-format";
import { parsePlanText } from "@/lib/domain/import/text";
import { IMPORT_LIMITS, type ImportedPlan } from "@/lib/domain/import/types";
import { getExercise } from "@/lib/domain/exercises/catalog";
import { ensureImportedExercises, removeUnusedImported, withCustomExercises } from "@/server/custom-exercises";
import { buildManualPlan, MANUAL_LIMITS, type ManualDay } from "@/lib/domain/training/manual";
import { TRAINING_ENGINE_VERSION } from "@/lib/domain/training/generator";
import type { PlanIssue } from "@/lib/domain/training/types";
import { normalizeGroups } from "@/lib/domain/training/supersets";
import { requireUser } from "@/server/auth";
import { getManualContext } from "@/server/plan-actions";
import { PENDING_SHARE_COOKIE } from "@/server/pending-share";
import { FetchBlockedError, FetchFailedError, safeFetchText } from "@/server/safe-fetch";


export type AnalyzeResult =
  | { ok: true; draft: ImportDraft; contentHash: string; importId: string }
  | { ok: false; message: string; app?: string; alternatives?: string[] };

const AP_HOSTS = ["alphaprogression.com", "www.alphaprogression.com"];
const HEVY_HOSTS = ["api.hevyapp.com"];

/** Test-Ersatzdienste (nur über Server-Konfiguration, nie über Nutzereingaben). */
function testBase(name: "AP_BASE_URL" | "HEVY_API_BASE_URL"): string | null {
  const v = process.env[name];
  return v && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(v) ? v : null;
}

/** Einfache Begrenzung externer Abrufe je Nutzer und Serverinstanz. */
const recent = new Map<string, number[]>();
function rateLimited(userId: string, max = 20, windowMs = 10 * 60_000): boolean {
  const now = Date.now();
  const list = (recent.get(userId) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= max) return true;
  list.push(now);
  recent.set(userId, list);
  return false;
}

function finish(plan: ImportedPlan): AnalyzeResult {
  if (!plan.days.length || !plan.days.some((d) => d.exercises.length))
    return { ok: false, message: "Im Inhalt wurde kein Trainingsplan erkannt. Jede Übung braucht eine eigene Zeile, z. B. „Bankdrücken 3x8-10“." };
  const contentHash = createHash("sha256").update(canonicalImport(plan)).digest("hex");
  return { ok: true, draft: buildDraft(plan), contentHash, importId: randomUUID() };
}

async function ownHosts(): Promise<string[]> {
  const h = await headers();
  const list = [h.get("host") ?? ""];
  if (process.env.NEXT_PUBLIC_SITE_URL) {
    try {
      list.push(new URL(process.env.NEXT_PUBLIC_SITE_URL).host);
    } catch {
      /* ignoriert */
    }
  }
  return list.filter(Boolean).map((x) => x.split(":")[0]);
}

const inputSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("link"), url: z.string().trim().min(4).max(500) }),
  z.object({ kind: z.literal("text"), text: z.string().min(1).max(IMPORT_LIMITS.maxTextChars) }),
  z.object({ kind: z.literal("file"), name: z.string().max(200), content: z.string().min(1).max(IMPORT_LIMITS.maxFileBytes) }),
  z.object({ kind: z.literal("share"), token: z.string().max(64) }),
]);

/**
 * Liest eine Quelle und erstellt einen Importentwurf. Speichert nichts.
 * Alle Inhalte gelten als nicht vertrauenswürdig: begrenzt, als Text behandelt, an keinen KI-Dienst gesendet.
 */
export async function analyzeImport(raw: unknown): Promise<AnalyzeResult> {
  const parsed = inputSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, message: "Die Eingabe ist zu groß oder ungültig." };
  const { supabase, userId } = await requireUser();
  // Eigene Übungen gleichen Namens werden bei der Zuordnung erkannt (keine Doppelten bei erneutem Import).
  return withCustomExercises(supabase, userId, () => analyzeInner(parsed.data, supabase, userId));
}

async function analyzeInner(input: z.infer<typeof inputSchema>, supabase: Awaited<ReturnType<typeof requireUser>>["supabase"], userId: string): Promise<AnalyzeResult> {
  try {
    if (input.kind === "text") return finish(parsePlanText(input.text));
    if (input.kind === "file") {
      const name = input.name.toLowerCase();
      if (name.endsWith(".json")) return finish(parsePlanJson(input.content));
      if (name.endsWith(".csv") || name.endsWith(".tsv")) return finish(parsePlanCsv(input.content));
      if (name.endsWith(".txt") || name.endsWith(".md")) return finish(parsePlanText(input.content));
      return { ok: false, message: "Dateityp nicht unterstützt. Möglich sind CSV, JSON und TXT." };
    }
    const link = input.kind === "share" ? ({ app: "spotter", supported: true, token: input.token } as const) : detectLink(input.url, await ownHosts());
    if (!link.supported) return { ok: false, message: link.reason, app: link.app === "invalid" ? undefined : LINK_APP_LABELS_DE[link.app], alternatives: link.alternatives };

    if (link.app === "spotter") {
      const { data, error } = await supabase.rpc("get_shared_plan", { p_token: link.token });
      if (error) throw error;
      if (!data) return { ok: false, message: "Diese Freigabe existiert nicht oder wurde widerrufen." };
      const snap = spotterPlanSchema.safeParse((data as { snapshot: unknown }).snapshot);
      if (!snap.success) return { ok: false, message: "Die Freigabe ist beschädigt und kann nicht importiert werden." };
      return finish(spotterPlanToImported(snap.data, "spotter"));
    }

    // Alpha Progression: öffentliche, serverseitig gerenderte Freigabeseite
    if (rateLimited(userId)) return { ok: false, message: "Zu viele Link-Importe in kurzer Zeit. Bitte versuche es in einigen Minuten erneut." };
    const base = testBase("AP_BASE_URL");
    const res = await safeFetchText(base ? `${base}/${link.code}` : link.url, {
      allowedHosts: AP_HOSTS,
      maxBytes: IMPORT_LIMITS.maxHtmlBytes,
      headers: { "accept-language": "de-DE,de;q=0.9" },
      allowLocalForTests: Boolean(base),
    });
    if (res.status === 404 || res.status === 410) return { ok: false, message: "Dieser Alpha-Progression-Link existiert nicht (mehr). Bitte teile den Plan in der App erneut." };
    if (res.status !== 200) return { ok: false, message: `Alpha Progression ist gerade nicht erreichbar (Status ${res.status}). Bitte später erneut versuchen.` };
    return finish(parseAlphaProgressionHtml(res.body));
  } catch (e) {
    if (e instanceof SourceFormatError || e instanceof CsvFormatError || e instanceof JsonFormatError) return { ok: false, message: e.message };
    if (e instanceof FetchBlockedError) return { ok: false, message: "Dieser Link wird aus Sicherheitsgründen nicht abgerufen." };
    if (e instanceof FetchFailedError) return { ok: false, message: `Abruf fehlgeschlagen: ${e.message}` };
    console.error("analyzeImport", e instanceof Error ? e.message : e);
    return { ok: false, message: "Der Import konnte nicht gelesen werden. Bitte versuche es erneut." };
  }
}

// ───────────── Hevy (offizielle API, Schlüssel des Nutzers, wird nicht gespeichert) ─────────────

const hevyKeySchema = z.string().trim().min(10).max(100).regex(/^[A-Za-z0-9-]+$/, "Der Schlüssel enthält ungültige Zeichen.");

async function hevyGet(path: string, key: string): Promise<unknown> {
  const base = testBase("HEVY_API_BASE_URL");
  const res = await safeFetchText(`${base ?? "https://api.hevyapp.com"}${path}`, {
    allowedHosts: HEVY_HOSTS,
    maxBytes: 2 * 1024 * 1024,
    headers: { "api-key": key, accept: "application/json" },
    allowLocalForTests: Boolean(base),
  });
  if (res.status === 401 || res.status === 403) throw new FetchFailedError("Hevy hat den API-Schlüssel abgelehnt. Der Schlüssel ist nur mit Hevy Pro verfügbar.", res.status);
  if (res.status === 429) throw new FetchFailedError("Hevy begrenzt gerade die Anfragen. Bitte gleich noch einmal versuchen.", 429);
  if (res.status !== 200) throw new FetchFailedError(`Hevy antwortet nicht wie erwartet (Status ${res.status}).`, res.status);
  try {
    return JSON.parse(res.body);
  } catch {
    throw new FetchFailedError("Hevy hat keine gültigen Daten geliefert.");
  }
}

async function hevyAll<T>(path: string, key: string, field: string, schema: z.ZodType<T>, maxPages = 10): Promise<T[]> {
  const out: T[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const data = (await hevyGet(`${path}?page=${page}&pageSize=10`, key)) as Record<string, unknown>;
    const list = z.array(schema).safeParse(data[field]);
    if (!list.success) throw new FetchFailedError("Unerwartetes Datenformat von Hevy.");
    out.push(...list.data);
    if (page >= Number(data.page_count ?? 1)) break;
  }
  return out;
}

export type HevyOverview =
  | { ok: true; folders: { id: number | null; title: string; routines: { id: string; title: string; exercises: number }[] }[] }
  | { ok: false; message: string };

export async function hevyOverview(rawKey: unknown): Promise<HevyOverview> {
  const key = hevyKeySchema.safeParse(rawKey);
  if (!key.success) return { ok: false, message: "Bitte gib einen gültigen Hevy-API-Schlüssel ein." };
  const { userId } = await requireUser();
  if (rateLimited(userId)) return { ok: false, message: "Zu viele Anfragen in kurzer Zeit. Bitte versuche es in einigen Minuten erneut." };
  try {
    const [folders, routines] = await Promise.all([
      hevyAll("/v1/routine_folders", key.data, "routine_folders", hevyFolderSchema),
      hevyAll("/v1/routines", key.data, "routines", hevyRoutineSchema),
    ]);
    const groups = [...folders].sort((a, b) => (a.index ?? 0) - (b.index ?? 0)).map((f) => ({ id: f.id as number | null, title: f.title, routines: [] as { id: string; title: string; exercises: number }[] }));
    const loose = { id: null, title: "Ohne Ordner", routines: [] as { id: string; title: string; exercises: number }[] };
    for (const r of routines) {
      const g = groups.find((x) => x.id === r.folder_id) ?? loose;
      g.routines.push({ id: r.id ?? "", title: r.title, exercises: r.exercises.length });
    }
    return { ok: true, folders: [...groups, loose].filter((g) => g.routines.length) };
  } catch (e) {
    return { ok: false, message: e instanceof FetchFailedError || e instanceof FetchBlockedError ? e.message : "Hevy ist gerade nicht erreichbar." };
  }
}

export async function hevyImport(rawKey: unknown, rawFolder: unknown, rawRoutineIds: unknown): Promise<AnalyzeResult> {
  const key = hevyKeySchema.safeParse(rawKey);
  const ids = z.array(z.string().max(64)).min(1).max(IMPORT_LIMITS.maxDays).safeParse(rawRoutineIds);
  const folder = z.string().max(80).nullable().safeParse(rawFolder);
  if (!key.success || !ids.success || !folder.success) return { ok: false, message: "Bitte wähle 1 bis 7 Routinen aus." };
  const { supabase, userId } = await requireUser();
  if (rateLimited(userId)) return { ok: false, message: "Zu viele Anfragen in kurzer Zeit. Bitte versuche es in einigen Minuten erneut." };
  try {
    const routines: HevyRoutine[] = [];
    for (const id of ids.data) {
      const data = (await hevyGet(`/v1/routines/${encodeURIComponent(id)}`, key.data)) as { routine?: unknown };
      const r = hevyRoutineSchema.safeParse(data.routine);
      if (!r.success) throw new FetchFailedError("Unerwartetes Datenformat von Hevy.");
      routines.push(r.data);
    }
    const plan = hevyRoutinesToPlan(folder.data, routines);
    return await withCustomExercises(supabase, userId, async () => finish(plan));
  } catch (e) {
    return { ok: false, message: e instanceof FetchFailedError || e instanceof FetchBlockedError ? e.message : "Hevy ist gerade nicht erreichbar." };
  }
}

// ───────────── Speichern ─────────────

const draftExercise = z.object({
  exerciseId: z.string().nullable(),
  /** Name in der Quelle: ohne Zuordnung wird daraus eine eigene Übung. */
  sourceName: z.string().trim().max(IMPORT_LIMITS.maxNameChars),
  removed: z.boolean(),
  sets: z.number().int().min(1).max(MANUAL_LIMITS.maxSets),
  repMin: z.number().int().min(1).max(MANUAL_LIMITS.maxReps),
  repMax: z.number().int().min(1).max(MANUAL_LIMITS.maxReps),
  targetRir: z.number().min(0).max(5).nullable(),
  restSeconds: z.number().int().min(0).max(600),
  warmupSets: z.number().int().min(0).max(4),
  supersetGroup: z.string().max(64).nullable(),
  notes: z.string().max(IMPORT_LIMITS.maxNoteChars).nullable(),
  startWeightKg: z.number().min(0).max(1000).nullable(),
  setStyle: z.enum(["straight", "dropset"]),
});
const saveSchema = z.object({
  importId: z.uuid(),
  contentHash: z.string().regex(/^[0-9a-f]{64}$/),
  source: z.string().max(40),
  name: z.string().trim().min(1, "Bitte gib dem Plan einen Namen.").max(80),
  days: z
    .array(z.object({ name: z.string().trim().max(40), weekday: z.number().int().min(0).max(6).nullable(), exercises: z.array(draftExercise).max(40) }))
    .min(1)
    .max(MANUAL_LIMITS.maxDays),
  activate: z.boolean(),
  force: z.boolean(),
  changeNote: z.string().max(300).nullable(),
});

export type SaveImportResult =
  | { ok: true; planId: string; activated: boolean }
  | { ok: false; message: string; issues?: PlanIssue[] }
  | { ok: false; duplicate: { planId: string; name: string; createdAt: string } };

type SaveInput = z.infer<typeof saveSchema>;

async function saveImportInner(input: SaveInput): Promise<SaveImportResult> {
  for (const d of input.days)
    for (const e of d.exercises) {
      if (e.removed) continue;
      if (!e.exerciseId || !getExercise(e.exerciseId)) return { ok: false, message: "Bitte ordne alle Übungen zu oder entferne sie." };
      if (e.repMax < e.repMin) return { ok: false, message: "Ein Wiederholungsbereich ist ungültig." };
    }
  // Entfernte Übungen fallen weg; Supersätze bleiben nur bei direkt aufeinanderfolgenden Übungen bestehen
  let n = 0;
  const days = input.days.map((d) => ({ ...d, exercises: normalizeGroups(d.exercises.filter((e) => !e.removed), () => `imp-${n++}`) }));
  if (days.some((d) => d.exercises.length === 0)) return { ok: false, message: "Jeder Trainingstag braucht mindestens eine Übung. Entferne leere Tage." };

  const { supabase } = await requireUser();
  const ctx = await getManualContext();
  const manual: ManualDay[] = days.map((d) => ({
    name: d.name,
    weekday: d.weekday,
    exercises: d.exercises.map((e) => ({
      exerciseId: e.exerciseId!,
      sets: e.sets,
      repMin: e.repMin,
      repMax: e.repMax,
      targetRir: e.targetRir ?? 2,
      restSeconds: e.restSeconds,
      warmupSets: e.warmupSets,
      supersetGroup: e.supersetGroup,
    })),
  }));
  const plan = buildManualPlan(manual, ctx);
  const errors = plan.issues.filter((i) => i.severity === "error");
  if (errors.length) return { ok: false, message: "Bitte behebe die markierten Fehler.", issues: errors };

  const fromShare = input.source === "spotter";
  const { data, error } = await supabase.rpc("import_training_plan", {
    p_import_id: input.importId,
    p_content_hash: input.contentHash,
    p_source: input.source,
    p_plan_source: fromShare ? "shared" : "imported",
    p_name: input.name,
    p_activate: input.activate,
    p_force: input.force,
    p_version: {
      split: "custom",
      style: "custom",
      engine_version: TRAINING_ENGINE_VERSION,
      generator_input: null,
      rationale: [
        fromShare
          ? "Von einem geteilten Spotter-Plan übernommen. Dauer und Volumen sind berechnete Schätzungen."
          : "Importierter Plan: Übungen, Sätze und Wiederholungen stammen aus deiner bisherigen App. Von Spotter ergänzte Werte wurden in der Vorschau markiert. Dauer und Volumen sind berechnete Schätzungen.",
        ...(input.changeNote ? [input.changeNote] : []),
      ],
      volume: plan.volume.filter((v) => v.effectiveSets > 0),
      issues: plan.issues,
      created_by: "user",
      change_note: fromShare ? "Aus Freigabe importiert" : "Importiert",
    },
    p_days: plan.days.map((d, i) => ({
      name: d.name,
      kind: "custom",
      weekday: d.weekday,
      exercises: d.exercises.map((e, j) => {
        const src = days[i].exercises[j];
        return {
          ...e,
          targetMuscle: e.targetMuscle ?? null,
          targetRir: src.targetRir,
          notes: src.notes,
          supersetGroup: src.supersetGroup,
          startWeightKg: src.startWeightKg,
          setStyle: src.setStyle,
        };
      }),
    })),
  });
  if (error) {
    console.error("import_training_plan", error.message);
    return { ok: false, message: "Speichern fehlgeschlagen. Bitte versuche es erneut." };
  }
  const result = data as { plan_id?: string; duplicate?: { plan_id: string; name: string; created_at: string } };
  if (result.duplicate) return { ok: false, duplicate: { planId: result.duplicate.plan_id, name: result.duplicate.name, createdAt: result.duplicate.created_at } };
  if (fromShare) (await cookies()).delete(PENDING_SHARE_COOKIE);
  revalidatePath("/training");
  revalidatePath("/today");
  return { ok: true, planId: result.plan_id!, activated: input.activate };
}

export async function dismissPendingShare() {
  (await cookies()).delete(PENDING_SHARE_COOKIE);
  revalidatePath("/training");
  revalidatePath("/today");
}

export async function saveImport(raw: unknown): ReturnType<typeof saveImportInner> {
  const parsed = saveSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Ungültige Eingabe." };
  const { supabase, userId } = await requireUser();

  // Nicht zugeordnete Übungen werden zu eigenen Übungen (je Name einmal, vorhandene gleichen Namens wiederverwendet).
  const open = parsed.data.days.flatMap((d) => d.exercises.filter((e) => !e.removed && !e.exerciseId));
  if (open.some((e) => !e.sourceName)) return { ok: false, message: "Bitte ordne alle Übungen zu oder entferne sie." };
  const ensured = await ensureImportedExercises(supabase, userId, open.map((e) => e.sourceName));
  if (!ensured.ok) return { ok: false, message: ensured.message };
  const input: SaveInput = {
    ...parsed.data,
    days: parsed.data.days.map((d) => ({
      ...d,
      exercises: d.exercises.map((e) => (e.removed || e.exerciseId ? e : { ...e, exerciseId: ensured.ids.get(e.sourceName) ?? null })),
    })),
  };

  // Eigene Übungen des Nutzers (inkl. gerade angelegter) gelten für Prüfung und Berechnung dieser Anfrage.
  const changed = ensured.created.length > 0 || ensured.restored.length > 0;
  const res = await withCustomExercises(supabase, userId, () => saveImportInner(input), { fresh: changed });
  if (!res.ok) {
    // Import nicht gespeichert: gerade angelegte Übungen wieder entfernen, wiederhergestellte wieder archivieren
    await removeUnusedImported(supabase, userId, ensured.created);
    if (ensured.restored.length) await supabase.from("exercises").update({ archived_at: new Date().toISOString() }).in("id", ensured.restored).eq("owner_id", userId);
  } else if (changed) revalidatePath("/training/exercises");
  return res;
}
