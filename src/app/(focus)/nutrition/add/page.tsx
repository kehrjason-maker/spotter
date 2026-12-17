import { Suspense } from "react";
import { PageSkeleton } from "@/components/layout/page";
import { AddFoodRoute } from "@/components/nutrition/focus-routes";
import { focusSession } from "../focus-data";

export const metadata = { title: "Lebensmittel hinzufügen" };

const fallback = (
  <div className="pt-16">
    <PageSkeleton withTitle={false} />
  </div>
);

async function Content() {
  const s = await focusSession(true);
  return (
    <Suspense fallback={fallback}>
      <AddFoodRoute timezone={s.timezone} photo={s.photo} />
    </Suspense>
  );
}

export default function AddPage() {
  return (
    <Suspense fallback={fallback}>
      <Content />
    </Suspense>
  );
}
