import { Suspense } from "react";
import { PageSkeleton } from "@/components/layout/page";
import { MealRoute } from "@/components/nutrition/focus-routes";
import { focusSession } from "../focus-data";

export const metadata = { title: "Mahlzeit" };

const fallback = (
  <div className="pt-16">
    <PageSkeleton withTitle={false} />
  </div>
);

async function Content() {
  const s = await focusSession();
  return (
    <Suspense fallback={fallback}>
      <MealRoute timezone={s.timezone} />
    </Suspense>
  );
}

export default function MealPage() {
  return (
    <Suspense fallback={fallback}>
      <Content />
    </Suspense>
  );
}
