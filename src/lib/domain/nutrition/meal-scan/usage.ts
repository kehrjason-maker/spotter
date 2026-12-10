/**
 * Kosten, Limits und Lernhinweise der Foto-Erfassung (reine Funktionen).
 */
import { normalize } from "@/lib/domain/search/fuzzy";
import type { SavedMeal } from "../collections";
import type { MealDraft } from "./draft";

/**
 * Listenpreise in US-Dollar je 1 Mio. Token, laut Anbieter-Doku (Anthropic Stand 2026-11-03,
 * Google Gemini API Stand 2026-12-07, kostenpflichtige Stufe; Denk-Token zählen als Ausgabe).
 * Cache-Schreiben = 1,25 × Eingabe (5-Minuten-Cache). Unbekannte Modelle → Kosten unbekannt (null).
 */
export const MODEL_PRICES: Record<string, { input: number; output: number; cacheRead: number; cacheWrite: number }> = {
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
  "claude-opus-4-8": { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
  "gemini-3-flash-preview": { input: 0.5, output: 3, cacheRead: 0.5, cacheWrite: 0.5 },
  "gemini-3.5-flash-lite": { input: 0.3, output: 2.5, cacheRead: 0.3, cacheWrite: 0.3 },
  "gemini-3.1-flash-lite": { input: 0.25, output: 1.5, cacheRead: 0.25, cacheWrite: 0.25 },
  "gemini-3.8-flash": { input: 0.75, output: 3.75, cacheRead: 0.75, cacheWrite: 0.75 },
};

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

/** Geschätzte Kosten in Mikro-Dollar (1 USD = 1 000 000), gerundet; null bei unbekanntem Modell. */
export function costMicroUsd(model: string, u: TokenUsage): number | null {
  const p = MODEL_PRICES[model];
  if (!p) return null;
  const usd = (u.inputTokens * p.input + u.outputTokens * p.output + u.cacheReadTokens * p.cacheRead + u.cacheWriteTokens * p.cacheWrite) / 1_000_000;
  return Math.round(usd * 1_000_000);
}

export interface ScanLimitConfig {
  freePerDay: number;
  proPerDay: number;
}

/** Tageslimit je Plan. Beta-Freischaltung zählt wie Pro (autorisierte Testkonten). */
export function dailyScanLimit(plan: "free" | "pro", cfg: ScanLimitConfig): number {
  return plan === "pro" ? cfg.proPerDay : cfg.freePerDay;
}

/** Hinweis bei erreichtem Tageslimit (Foto, Sprache und Text teilen sich einen Zähler). */
export function limitMessage(limit: number): string {
  return `Du hast heute alle ${limit} KI-Erfassungen genutzt (Foto, Sprache und Text zusammen). Morgen geht es wieder. Bis dahin kannst du manuell eintragen.`;
}

// ───────────────────────── Lernen aus Korrekturen ─────────────────────────

export interface CorrectionPair {
  name: string;
  referenceId: number | null;
  aiGrams: number | null;
  finalGrams: number;
}

/**
 * Lebensmittel, deren Menge der Nutzer wiederholt korrigiert (mind. 2 Mal, Abweichung ≥ 15 %).
 * Ergebnis: typisches Verhältnis endgültige/geschätzte Menge (Median) – als Hinweis für die KI,
 * nie als Ersatz für die Bildanalyse.
 */
export function correctionHints(pairs: CorrectionPair[], minCount = 2): { name: string; ratio: number; count: number }[] {
  const groups = new Map<string, { name: string; ratios: number[] }>();
  for (const p of pairs) {
    if (!p.aiGrams || p.aiGrams <= 0 || p.finalGrams <= 0) continue;
    const key = p.referenceId !== null ? `ref:${p.referenceId}` : `name:${normalize(p.name)}`;
    const g = groups.get(key) ?? { name: p.name, ratios: [] };
    g.ratios.push(p.finalGrams / p.aiGrams);
    groups.set(key, g);
  }
  const out: { name: string; ratio: number; count: number }[] = [];
  for (const g of groups.values()) {
    if (g.ratios.length < minCount) continue;
    const s = [...g.ratios].sort((a, b) => a - b);
    const mid = s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
    if (Math.abs(mid - 1) < 0.15) continue;
    out.push({ name: g.name, ratio: Math.round(mid * 100) / 100, count: s.length });
  }
  return out.sort((a, b) => b.count - a.count).slice(0, 8);
}

/**
 * Gespeicherte Mahlzeiten, die zum Foto passen (gleiche Bestandteile). Vorschlag, keine Ersetzung.
 * Ähnlichkeit = Anteil gemeinsamer Bestandteile an der größeren Liste (Namen grob verglichen).
 */
export function matchingSavedMeals(d: MealDraft, saved: SavedMeal[], minScore = 0.6): { meal: SavedMeal; score: number }[] {
  const key = (name: string) => normalize(name).split(" ")[0]?.slice(0, 6) ?? "";
  const mine = new Set(d.items.map((it) => key(it.food?.name ?? it.detectedName)).filter(Boolean));
  if (!mine.size) return [];
  return saved
    .map((meal) => {
      const theirs = new Set(meal.items.map((i) => key(i.name)).filter(Boolean));
      let common = 0;
      for (const k of mine) if (theirs.has(k)) common++;
      return { meal, score: common / Math.max(mine.size, theirs.size, 1) };
    })
    .filter((m) => m.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2);
}
