"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, type ComponentProps } from "react";
import { MEAL_SLOTS, type MealSlot } from "@/lib/domain/nutrition/diary";
import { DiaryDay } from "./diary-day";

type Props = Omit<ComponentProps<typeof DiaryDay>, "autoAdd">;

/** Schnellaktionen (`?add=frühstück&mode=scan`) im Browser auswerten, damit die Seite selbst nicht von der URL abhängt. */
function WithAutoAdd(props: Props) {
  const sp = useSearchParams();
  const add = sp.get("add");
  const mode = sp.get("mode");
  const autoAdd =
    add && (MEAL_SLOTS as readonly string[]).includes(add) && add !== "custom"
      ? { slot: add as MealSlot, mode: mode === "scan" ? ("scan" as const) : mode === "photo" ? ("photo" as const) : mode === "voice" ? ("voice" as const) : ("search" as const) }
      : null;
  return <DiaryDay {...props} autoAdd={autoAdd} />;
}

export function DiaryDayFromUrl(props: Props) {
  return (
    <Suspense fallback={null}>
      <WithAutoAdd {...props} />
    </Suspense>
  );
}
