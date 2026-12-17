import { Suspense } from "react";
import { PageSkeleton } from "@/components/layout/page";
import { DayRoute } from "@/components/nutrition/focus-routes";
import { focusSession } from "../focus-data";

export const metadata = { title: "Tagesanalyse" };

const fallback = (
  <div className="pt-16">
    <PageSkeleton withTitle={false} />
  </div>
);

async function Content() {
  const s = await focusSession();
  return (
    <Suspense fallback={fallback}>
      <DayRoute timezone={s.timezone} />
    </Suspense>
  );
}

export default function DayPage() {
  return (
    <Suspense fallback={fallback}>
      <Content />
    </Suspense>
  );
}
