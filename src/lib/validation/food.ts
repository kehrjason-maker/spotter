import { z } from "zod";
import { ENTRY_LIMITS, MEAL_SLOTS } from "@/lib/domain/nutrition/diary";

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
