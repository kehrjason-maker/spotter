"use client";

/**
 * Ernährungs-Unterseiten: Tag, Mahlzeit und Erfassungsart kommen aus der URL (im Browser gelesen),
 * damit die Seite selbst zur vorgeladenen App Shell gehört und ohne Serverweg öffnet.
 */
import { useSearchParams } from "next/navigation";
import { todayInZone } from "@/lib/dates";
import { parseFocusParams } from "@/lib/domain/nutrition/focus-params";
import { AddFood, type PhotoStatus } from "./add-food";
import { MealDetail } from "./meal-detail";
import { DayAnalysis } from "./day-analysis";

function useFocusParams(timezone: string) {
  const sp = useSearchParams();
  const today = todayInZone(timezone);
  return { today, ...parseFocusParams((k) => sp.get(k), today) };
}

export function AddFoodRoute({ timezone, photo }: { timezone: string; photo: PhotoStatus | null }) {
  const p = useFocusParams(timezone);
  return <AddFood key={`${p.date}|${p.slot}|${p.label ?? ""}|${p.method ?? ""}`} date={p.date} today={p.today} slot={p.slot} label={p.label} photo={photo} initialMethod={p.method} />;
}

export function MealRoute({ timezone }: { timezone: string }) {
  const p = useFocusParams(timezone);
  return <MealDetail key={`${p.date}|${p.slot}|${p.label ?? ""}`} initial={null} today={p.today} date={p.date} slot={p.slot} label={p.label} />;
}

export function DayRoute({ timezone }: { timezone: string }) {
  const p = useFocusParams(timezone);
  return <DayAnalysis key={p.date} initial={null} today={p.today} date={p.date} />;
}
