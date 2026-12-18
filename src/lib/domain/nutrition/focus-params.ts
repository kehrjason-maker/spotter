import { addDays } from "@/lib/dates";
import { MEAL_SLOTS, type MealSlot } from "./diary";

export const ADD_METHODS = ["search", "photo", "barcode", "voice", "saved", "own"] as const;
export type AddMethod = (typeof ADD_METHODS)[number];

export interface FocusParams {
  date: string;
  slot: MealSlot;
  label: string | null;
  method: AddMethod | null;
}

const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

/**
 * URL der Ernährungs-Unterseiten (Erfassen, Mahlzeit, Tagesanalyse) auswerten: Tag höchstens 7 Tage
 * in der Zukunft und 5 Jahre zurück (sonst heute), Mahlzeit (sonst Snacks), Name nur für eigene
 * Mahlzeiten (höchstens 60 Zeichen), Erfassungsart.
 */
export function parseFocusParams(get: (key: string) => string | null | undefined, today: string): FocusParams {
  const raw = get("date");
  const date = isDate(raw) && raw <= addDays(today, 7) && raw >= addDays(today, -365 * 5) ? raw : today;
  const s = get("slot");
  const slot: MealSlot = s && (MEAL_SLOTS as readonly string[]).includes(s) ? (s as MealSlot) : "snack";
  const rawLabel = get("label")?.trim().slice(0, 60) || null;
  const label = slot === "custom" ? (rawLabel ?? "Weitere") : null;
  const m = get("method");
  const method = m && (ADD_METHODS as readonly string[]).includes(m) ? (m as AddMethod) : null;
  return { date, slot, label, method };
}
