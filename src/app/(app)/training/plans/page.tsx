import { ArrowLeft, Import, PencilRuler, Sparkles } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/layout/page";
import { PlanMenu } from "@/components/training/plan-actions";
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
  const active = plans.find((p) => p.is_active) ?? null;
  const archived = plans.filter((p) => p.archived_at);
  const row = (p: (typeof plans)[number]) => (
    <li key={p.id} className={cn("flex items-center rounded-card pr-2", p.is_active && "bg-primary-soft/40")}>
      <Link href={`/training/plans/${p.id}`} className="min-w-0 flex-1 rounded-card py-3 pl-4 pr-2 hover:bg-surface-2/60">
        <div className="min-w-0 flex-1">
          {p.is_active ? <p className="mb-0.5 text-[12px] font-semibold uppercase tracking-wide text-primary">Aktiver Plan</p> : null}
          <PlanSummary plan={p} data={planCardData(p, lookup, tz)} extra={extra.get(p.id)} />
        </div>
      </Link>
      <PlanMenu plan={{ id: p.id, name: p.name, isActive: Boolean(p.is_active), archived: Boolean(p.archived_at) }} activeName={active?.name ?? null} />
    </li>
  );
  return (
    <div className="space-y-6">
      {/* Neue Pläne entstehen hier: generieren, selbst erstellen oder importieren (gleichrangig, kein verstecktes Menü). */}
      <div className="grid grid-cols-3 gap-2">
        {[
          { href: "/onboarding?edit=1", icon: <Sparkles className="h-5 w-5" />, label: "Generieren" },
          { href: "/training/builder", icon: <PencilRuler className="h-5 w-5" />, label: "Selbst erstellen" },
          { href: "/training/import", icon: <Import className="h-5 w-5" />, label: "Plan importieren" },
        ].map((a) => (
          <Link
            key={a.href}
            href={a.href}
            className="flex min-h-20 flex-col items-center justify-center gap-1.5 rounded-card bg-surface px-2 py-3 text-center text-[13px] font-semibold leading-tight hover:bg-surface-2"
          >
            <span className="text-primary">{a.icon}</span>
            {a.label}
          </Link>
        ))}
      </div>
      {visible.length ? (
        <ul className="divide-y divide-border rounded-card bg-surface">{visible.map(row)}</ul>
      ) : (
        <p className="text-[15px] text-muted">Noch keine gespeicherten Pläne.</p>
      )}
      {archived.length ? (
        <details>
          <summary className="cursor-pointer py-2">
            <span className="font-semibold">Archiviert ({archived.length})</span>
          </summary>
          <ul className="mt-3 divide-y divide-border rounded-card bg-surface">{archived.map(row)}</ul>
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
