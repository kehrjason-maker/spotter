"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { CollectionItem, Recipe, SavedMeal } from "@/lib/domain/nutrition/collections";
import type { MealSlot } from "@/lib/domain/nutrition/diary";
import { collectionSchema } from "@/lib/validation/food";
import { currentUser } from "@/server/auth";

type ItemRow = {
  position: number;
  food_id: string | null;
  name_snapshot: string | null;
  amount_g: number | string | null;
  quantity: number | string | null;
  portion_label: string | null;
  kcal: number | string | null;
  protein_g: number | string | null;
  carbs_g: number | string | null;
  fat_g: number | string | null;
  fiber_g: number | string | null;
};
const ITEM_COLS = "position, food_id, name_snapshot, amount_g, quantity, portion_label, kcal, protein_g, carbs_g, fat_g, fiber_g";
const num = (v: number | string | null) => (v === null ? null : Number(v));

function rowToItem(r: ItemRow): CollectionItem {
  return {
    foodId: r.food_id,
    name: r.name_snapshot ?? "Unbenannt",
    amountG: num(r.amount_g),
    quantity: num(r.quantity),
    portionLabel: r.portion_label,
    nutrients: { kcal: num(r.kcal), proteinG: num(r.protein_g), carbsG: num(r.carbs_g), fatG: num(r.fat_g), fiberG: num(r.fiber_g) },
  };
}
const byPos = (a: ItemRow, b: ItemRow) => a.position - b.position;

/** Eigene gespeicherte Mahlzeiten und Rezepte (zuletzt geändert zuerst). */
export async function listCollections(): Promise<{ ok: true; meals: SavedMeal[]; recipes: Recipe[] } | { ok: false; message: string }> {
  const user = await currentUser();
  if (!user) return { ok: false, message: "Bitte melde dich erneut an." };
  const [meals, recipes] = await Promise.all([
    user.supabase.from("meals").select(`id, name, default_slot, meal_items(${ITEM_COLS})`).eq("user_id", user.userId).order("updated_at", { ascending: false }).limit(100),
    user.supabase
      .from("recipes")
      .select(`id, name, servings, instructions, recipe_ingredients(${ITEM_COLS})`)
      .eq("user_id", user.userId)
      .order("updated_at", { ascending: false })
      .limit(100),
  ]);
  if (meals.error || recipes.error) return { ok: false, message: "Laden fehlgeschlagen." };
  return {
    ok: true,
    meals: meals.data.map((m) => ({
      id: m.id,
      name: m.name,
      slot: m.default_slot as MealSlot | null,
      items: ((m.meal_items ?? []) as ItemRow[]).sort(byPos).map(rowToItem),
    })),
    recipes: recipes.data.map((r) => ({
      id: r.id,
      name: r.name,
      servings: Number(r.servings),
      instructions: r.instructions,
      items: ((r.recipe_ingredients ?? []) as ItemRow[]).sort(byPos).map(rowToItem),
    })),
  };
}

export type SaveCollectionResult = { ok: true; id: string } | { ok: false; message: string };

/** Speichert (oder ersetzt beim Bearbeiten) eine Mahlzeit bzw. ein Rezept in einer Transaktion. */
export async function saveCollection(input: unknown): Promise<SaveCollectionResult> {
  const parsed = collectionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Ungültige Angaben." };
  const user = await currentUser();
  if (!user) return { ok: false, message: "Bitte melde dich erneut an." };
  const p = parsed.data;
  const payload = {
    ...p,
    items: p.items.map((i) => ({ foodId: i.foodId, name: i.name, amountG: i.amountG, quantity: i.quantity, portionLabel: i.portionLabel, ...i.nutrients })),
  };
  const { data, error } = await user.supabase.rpc("save_food_collection", { p: payload });
  if (error) {
    console.error("save_food_collection", error.message);
    return { ok: false, message: "Speichern fehlgeschlagen." };
  }
  revalidatePath("/nutrition/recipes");
  return { ok: true, id: data as string };
}

/**
 * Löscht eine eigene Mahlzeit bzw. ein Rezept. Tagebucheinträge bleiben unverändert,
 * weil sie eigene Snapshots haben (Verweis wird nur geleert).
 */
export async function deleteCollection(kind: unknown, id: unknown): Promise<{ ok: boolean }> {
  const k = z.enum(["meal", "recipe"]).safeParse(kind);
  const i = z.uuid().safeParse(id);
  if (!k.success || !i.success) return { ok: false };
  const user = await currentUser();
  if (!user) return { ok: false };
  const { error } = await user.supabase
    .from(k.data === "meal" ? "meals" : "recipes")
    .delete()
    .eq("user_id", user.userId)
    .eq("id", i.data);
  revalidatePath("/nutrition/recipes");
  return { ok: !error };
}
