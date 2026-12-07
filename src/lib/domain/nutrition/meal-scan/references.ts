/**
 * Referenz-Lebensmittel für die Foto-Erfassung: die lokalen USDA-Grundnahrungsmittel.
 * Die KI wählt daraus per ID; Nährwerte kommen immer von hier, nie von der KI.
 */
import { normalize } from "@/lib/domain/search/fuzzy";
import { BASIC_FOODS, searchBasicFoods } from "../basic-foods";
import type { FoodItem } from "../diary";

const byId = new Map(BASIC_FOODS.map((b) => [b.fdcId, b]));

export function referenceFood(id: number): FoodItem | null {
  return byId.get(id)?.food ?? null;
}

export function isReference(id: number): boolean {
  return byId.has(id);
}

/** Katalog für die KI (eine Zeile je Eintrag, stabil sortiert für Prompt-Caching). */
export function referenceCatalog(): string {
  return [...BASIC_FOODS]
    .sort((a, b) => a.fdcId - b.fdcId)
    .map((b) => `${b.fdcId}|${b.food.name}`)
    .join("\n");
}

/** Referenz-ID eines Lebensmittels (für Lernhinweise), sonst null. */
export function referenceIdOf(food: Pick<FoodItem, "name" | "source" | "id">): number | null {
  if (food.source !== "spotter_curated" || food.id) return null;
  return BASIC_FOODS.find((b) => b.food.name === food.name)?.fdcId ?? null;
}

const COOKED = /(gegart|gebraten|gekocht|gegrillt|geschmort|frittiert|gebacken)/;

/**
 * Lokale Suche nach einem Begriff, bevorzugt in derselben Zubereitung wie `like`
 * („Pute“ für ein gebratenes Gericht → gegartes Putenfleisch statt roh).
 * Gibt nur Treffer zurück, bei denen alle Suchwörter vorkommen.
 */
export function findReference(term: string, like?: string | null): FoodItem | null {
  const hits = searchBasicFoods(term, 8);
  if (!hits.length) return null;
  const words = normalize(term).split(" ").filter((w) => w.length >= 3);
  const strict = hits.filter((h) => {
    const terms = normalize([h.name, ...(BASIC_FOODS.find((b) => b.food === h)?.terms ?? [])].join(" ")).split(" ");
    return words.every((w) => terms.some((t) => t.startsWith(w.slice(0, Math.max(4, w.length - 2))) || w.startsWith(t.slice(0, Math.max(4, t.length - 1)))));
  });
  const pool = strict.length ? strict : [];
  if (!pool.length) return null;
  if (like && COOKED.test(like.toLowerCase())) return pool.find((h) => COOKED.test(h.name.toLowerCase())) ?? pool[0];
  if (like && /\broh\b/.test(like.toLowerCase())) return pool.find((h) => /\broh\b/.test(h.name.toLowerCase())) ?? pool[0];
  return pool[0];
}

/** Getränke im Referenzkatalog (für Korrekturen wie „Das Getränk ist Cola Zero“). */
const DRINK_IDS = new Set([174852, 175099, 173205, 174821, 174822, 169098, 173933, 168746, 173190, 174837, 171890, 173227, 173647, 171265, 170872]);
export function isDrinkReference(id: number | null): boolean {
  return id !== null && DRINK_IDS.has(id);
}

/** Fette, die beim Braten zugesetzt werden (für „ohne Öl“). */
const FAT_IDS = new Set([171413, 172336, 171017, 173410]);
export function isAddedFatReference(id: number | null): boolean {
  return id !== null && FAT_IDS.has(id);
}
