/**
 * Genauigkeitstest der Foto-Erfassung mit ECHTEN, GEWOGENEN Mahlzeiten.
 *
 *   ANTHROPIC_API_KEY=… pnpm meal-scan:eval            # alle Mahlzeiten
 *   ANTHROPIC_API_KEY=… pnpm meal-scan:eval -- --limit 3
 *
 * Erwartet `data/meal-scan-eval/meals.json` (Format siehe docs/MEAL_SCAN.md) und die Fotos daneben.
 * Jeder Lauf kostet echtes Geld beim KI-Anbieter (Kosten werden pro Mahlzeit ausgegeben).
 * Es werden keine Ergebnisse erfunden: Ohne Daten oder Schlüssel bricht das Skript mit Anleitung ab.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDraft, summarize } from "@/lib/domain/nutrition/meal-scan/draft";
import { isReference } from "@/lib/domain/nutrition/meal-scan/references";
import { sanitizeScan } from "@/lib/domain/nutrition/meal-scan/schema";
import { costMicroUsd } from "@/lib/domain/nutrition/meal-scan/usage";
import { AnthropicProvider } from "@/server/meal-scan/anthropic";
import type { ScanImage } from "@/server/meal-scan/provider";

interface EvalMeal {
  id: string;
  photo: string;
  photo2?: string;
  /** Gewogene Bestandteile (Rohgewicht oder Fertiggewicht, wie gegessen). */
  weighed: { name: string; grams: number }[];
  /** Aus Waage + Etiketten/Referenzwerten selbst berechnete Summe. */
  truth: { kcal: number; proteinG: number; carbsG: number; fatG: number };
  notes?: string;
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "data", "meal-scan-eval");
const file = join(dir, "meals.json");

function usage(msg: string): never {
  console.log(`${msg}

So entsteht ein Testdatensatz (mind. 20 Mahlzeiten, gemischt: Teller, Bowl, Brot, Fertigprodukt, Restaurant):
  1. Jede Zutat vor dem Essen wiegen (Küchenwaage), Etikett oder Rezept notieren.
  2. Mahlzeit von schräg oben fotografieren (wie in der App), Foto nach ${dir}/fotos/ legen.
  3. Eintrag in ${file}:
     { "id": "m01", "photo": "fotos/m01.jpg", "weighed": [{ "name": "Reis gekocht", "grams": 212 }],
       "truth": { "kcal": 640, "proteinG": 42, "carbsG": 70, "fatG": 18 } }
  4. ANTHROPIC_API_KEY setzen und erneut starten.`);
  process.exit(1);
}

if (!existsSync(file)) usage("Keine Testdaten gefunden – es gibt noch keine gemessene Genauigkeit.");
const key = process.env.ANTHROPIC_API_KEY;
if (!key) usage("ANTHROPIC_API_KEY fehlt.");

const limitArg = process.argv.indexOf("--limit");
const meals = (JSON.parse(readFileSync(file, "utf8")) as EvalMeal[]).slice(0, limitArg > 0 ? Number(process.argv[limitArg + 1]) : undefined);
if (!meals.length) usage("meals.json ist leer.");
const model = process.env.MEAL_SCAN_MODEL ?? "claude-haiku-5-5";
const effort = (process.env.MEAL_SCAN_EFFORT ?? "low") as "low" | "medium" | "high";
const provider = new AnthropicProvider(key, model, effort);

const mediaType = (p: string): ScanImage["mediaType"] => (extname(p).toLowerCase() === ".png" ? "image/png" : extname(p).toLowerCase() === ".webp" ? "image/webp" : "image/jpeg");
const image = (p: string): ScanImage => ({ mediaType: mediaType(p), base64: readFileSync(join(dir, p)).toString("base64") });

const rows: Record<string, unknown>[] = [];
for (const m of meals) {
  const t0 = Date.now();
  try {
    const call = await provider.analyze({ images: [image(m.photo), ...(m.photo2 ? [image(m.photo2)] : [])], context: "", signal: AbortSignal.timeout(90_000) });
    const ms = Date.now() - t0;
    const scan = sanitizeScan(call.output, isReference);
    if (!scan) throw new Error("ungültige Ausgabe");
    let n = 0;
    const s = summarize(buildDraft(scan, scan.items.map(() => null), () => `k${n++}`));
    const err = s.kcal - m.truth.kcal;
    rows.push({
      id: m.id,
      truthKcal: m.truth.kcal,
      estKcal: s.kcal,
      errKcal: err,
      errPct: Math.round((err / m.truth.kcal) * 1000) / 10,
      inRange: s.low <= m.truth.kcal && m.truth.kcal <= s.high,
      errProtein: s.nutrients.proteinG === null ? null : Math.round(s.nutrients.proteinG - m.truth.proteinG),
      errCarbs: s.nutrients.carbsG === null ? null : Math.round(s.nutrients.carbsG - m.truth.carbsG),
      errFat: s.nutrients.fatG === null ? null : Math.round(s.nutrients.fatG - m.truth.fatG),
      itemsDetected: scan.items.length,
      itemsWeighed: m.weighed.length,
      unknownItems: s.unknown.length,
      ms,
      costUsd: (costMicroUsd(call.model, call.usage) ?? NaN) / 1e6,
      model: call.model,
    });
    console.log(`${m.id}: ${s.kcal} kcal geschätzt, ${m.truth.kcal} gewogen (${err > 0 ? "+" : ""}${err}), ${ms} ms`);
  } catch (e) {
    rows.push({ id: m.id, error: (e as Error).message, ms: Date.now() - t0 });
    console.log(`${m.id}: Fehler – ${(e as Error).message}`);
  }
}

const ok = rows.filter((r) => !("error" in r)) as { errKcal: number; errPct: number; inRange: boolean; errProtein: number | null; ms: number; costUsd: number }[];
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : NaN;
};
const summary = {
  date: new Date().toISOString(),
  model,
  effort,
  meals: rows.length,
  failed: rows.length - ok.length,
  kcalMAE: Math.round(mean(ok.map((r) => Math.abs(r.errKcal)))),
  kcalMeanAbsPct: Math.round(mean(ok.map((r) => Math.abs(r.errPct))) * 10) / 10,
  kcalBias: Math.round(mean(ok.map((r) => r.errKcal))),
  shareInRange: Math.round((ok.filter((r) => r.inRange).length / (ok.length || 1)) * 100),
  proteinMAE: Math.round(mean(ok.flatMap((r) => (r.errProtein === null ? [] : [Math.abs(r.errProtein)])))),
  medianMs: median(ok.map((r) => r.ms)),
  meanCostUsd: Math.round(mean(ok.map((r) => r.costUsd)) * 10000) / 10000,
};
console.log("\nZusammenfassung", summary);
const out = join(dir, `results-${summary.date.slice(0, 10)}.json`);
writeFileSync(out, JSON.stringify({ summary, rows }, null, 2));
console.log(`Gespeichert: ${out}`);
