import { ArrowLeft, ChevronRight, Import, Plus } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/layout/page";
import { ButtonLink } from "@/components/ui/button";
import { SectionTitle } from "@/components/ui/card";
import { PlanSummary, planCardData } from "@/components/training/plan-card";
import { cn } from "@/lib/cn";
import { disambiguate } from "@/lib/domain/training/plan-info";
import { requireUser } from "@/server/auth";
import { exerciseLookup, getCustomExercises } from "@/server/custom-exercises";
import { getPlanLibrary, getProfile } from "@/server/queries";

export const metadata = { title: "Meine Pläne" };

async function PlansContent() {
  const { supabase, userId } = await requireUser();
  const [plans, profile, custom] = await Promise.all([getPlanLibrary(supabase, userId), getProfile(supabase, userId), getCustomExercises(supabase, userId)]);
  const tz = profile?.timezone ?? "Europe/Berlin";
  const lookup = exerciseLookup(custom);
  const extra = disambiguate(
    plans.map((p) => ({ id: p.id, name: p.name, createdAt: p.created_at })),
    tz,
  );
  const visible = plans.filter((p) => !p.archived_at);
  const archived = plans.filter((p) => p.archived_at);
  const row = (p: (typeof plans)[number]) => (
    <li key={p.id}>
      <Link href={`/training/plans/${p.id}`} className={cn("flex items-center gap-3 px-4 py-3 hover:bg-surface-2/60", p.is_active && "bg-primary-soft/40")}>
        <div className="min-w-0 flex-1">
          {p.is_active ? <p className="mb-0.5 text-[12px] font-semibold uppercase tracking-wide text-primary">Aktiver Plan</p> : null}
          <PlanSummary plan={p} data={planCardData(p, lookup, tz)} extra={extra.get(p.id)} />
        </div>
        <ChevronRight className="h-5 w-5 shrink-0 text-muted" aria-hidden />
      </Link>
    </li>
  );
  return (
    <div className="space-y-6">
      {/* Neue Pläne entstehen hier: gleichrangig importieren oder selbst erstellen (kein verstecktes Menü). */}
      <div className="grid grid-cols-2 gap-2">
        <ButtonLink href="/training/import" variant="secondary">
          <Import className="h-4 w-4" /> Plan importieren
        </ButtonLink>
        <ButtonLink href="/training/builder" variant="secondary">
          <Plus className="h-4 w-4" /> Selbst erstellen
        </ButtonLink>
      </div>
      {visible.length ? (
        <ul className="divide-y divide-border overflow-hidden rounded-card bg-surface">{visible.map(row)}</ul>
      ) : (
        <p className="text-[15px] text-muted">Noch keine gespeicherten Pläne.</p>
      )}
      {archived.length ? (
        <details>
          <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
            <SectionTitle className="mb-0">Archiviert ({archived.length})</SectionTitle>
          </summary>
          <ul className="mt-3 divide-y divide-border overflow-hidden rounded-card bg-surface opacity-80">{archived.map(row)}</ul>
        </details>
      ) : null}
    </div>
  );
}

export default function PlansPage() {
  return (
    <div className="space-y-4 pt-4">
      <Link href="/training" className="inline-flex h-10 items-center gap-1 text-sm text-muted hover:text-text">
        <ArrowLeft className="h-4 w-4" /> Training
      </Link>
      <h1 className="text-[26px] font-semibold tracking-tight">Meine Pläne</h1>
      <Suspense fallback={<PageSkeleton withTitle={false} />}>
        <PlansContent />
      </Suspense>
    </div>
  );
}
