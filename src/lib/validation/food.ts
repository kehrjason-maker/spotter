import { z } from "zod";
import { ENTRY_LIMITS, MEAL_SLOTS } from "@/lib/domain/nutrition/diary";
import { energyConflict } from "@/lib/domain/nutrition/nutrients";

const n = (max: number) => z.number().min(0).max(max).nullable();

/** Prüfung eines vom Client gesendeten Tagebucheintrags. */
export const diaryEntrySchema = z.object({
  id: z.uuid(),
  date: z.iso.date(),
  slot: z.enum(MEAL_SLOTS),
  label: z.string().trim().max(60).nullable(),
  foodId: z.uuid().nullable(),
  name: z.string().trim().min(1).max(200),
  amountG: n(ENTRY_LIMITS.maxAmountG),
  quantity: n(ENTRY_LIMITS.maxQuantity),
  portionLabel: z.string().max(80).nullable(),
  nutrients: z.object({
    kcal: n(ENTRY_LIMITS.maxKcal),
    proteinG: n(ENTRY_LIMITS.maxMacroG),
    carbsG: n(ENTRY_LIMITS.maxMacroG),
    fatG: n(ENTRY_LIMITS.maxMacroG),
    fiberG: n(ENTRY_LIMITS.maxMacroG),
  }),
  updatedAt: z.iso.datetime({ offset: true }),
  deletedAt: z.iso.datetime({ offset: true }).nullable(),
});

export const diaryBatchSchema = z.array(diaryEntrySchema).min(1).max(100);

const per100 = (max: number) => z.number().min(0).max(max).nullable();

/** Eigenes Lebensmittel (Werte je 100 g bzw. 100 ml, wie auf der Verpackung). */
export const userFoodSchema = z
  .object({
    name: z.string().trim().min(2, "Bitte einen Namen angeben.").max(160),
    brand: z.string().trim().max(80).nullable(),
    barcode: z
      .string()
      .regex(/^\d{8}$|^\d{12,14}$/, "Barcode muss 8, 12, 13 oder 14 Ziffern haben.")
      .nullable(),
    basis: z.enum(["100g", "100ml"]),
    kcal: z.number().min(0).max(950, "Mehr als 950 kcal je 100 g ist nicht möglich."),
    proteinG: per100(100),
    carbsG: per100(100),
    fatG: per100(100),
    fiberG: per100(100),
    sugarG: per100(100),
    saltG: per100(100),
    portion: z.object({ label: z.string().trim().min(1).max(40), grams: z.number().gt(0).max(5000) }).nullable(),
  })
  .refine((f) => (f.proteinG ?? 0) + (f.carbsG ?? 0) + (f.fatG ?? 0) <= 100, { message: "Protein, Kohlenhydrate und Fett zusammen können nicht über 100 g je 100 g liegen.", path: ["fatG"] })
  .refine((f) => f.sugarG === null || f.carbsG === null || f.sugarG <= f.carbsG, { message: "Zucker kann nicht mehr sein als Kohlenhydrate.", path: ["sugarG"] })
  .superRefine((f, ctx) => {
    const conflict = energyConflict(f);
    if (conflict) ctx.addIssue({ code: "custom", message: conflict.replace(" kcal passen", " kcal je 100 g passen"), path: ["kcal"] });
  });

export type UserFoodInput = z.infer<typeof userFoodSchema>;

const collectionItem = z.object({
  foodId: z.uuid().nullable(),
  name: z.string().trim().min(1).max(200),
  amountG: n(ENTRY_LIMITS.maxAmountG),
  quantity: z.number().gt(0).max(ENTRY_LIMITS.maxQuantity).nullable(),
  portionLabel: z.string().max(80).nullable(),
  nutrients: diaryEntrySchema.shape.nutrients,
});

/** Gespeicherte Mahlzeit oder Rezept (Bestandteile als Snapshots). */
export const collectionSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("meal"),
    id: z.uuid(),
    name: z.string().trim().min(1, "Bitte einen Namen angeben.").max(80),
    slot: z.enum(MEAL_SLOTS).nullable(),
    items: z.array(collectionItem).min(1).max(40),
  }),
  z.object({
    kind: z.literal("recipe"),
    id: z.uuid(),
    name: z.string().trim().min(1, "Bitte einen Namen angeben.").max(80),
    servings: z.number().gt(0).max(50),
    instructions: z.string().trim().max(4000).nullable(),
    items: z.array(collectionItem).min(1).max(40),
  }),
]);
export type CollectionInput = z.infer<typeof collectionSchema>;
