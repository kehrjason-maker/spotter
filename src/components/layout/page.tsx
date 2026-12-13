import type { ReactNode } from "react";

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <header className="flex items-start justify-between gap-4 pb-5 pt-4">
      <div className="min-w-0">
        {subtitle ? <p className="text-sm text-muted">{subtitle}</p> : null}
        <h1 className="truncate text-[26px] font-semibold tracking-tight">{title}</h1>
      </div>
      <div className="flex items-center gap-2 pt-1">
        {action}
      </div>
    </header>
  );
}

/**
 * Kopf der Haupt-Tabs (Heute, Training, Ernährung, Fortschritt, Profil): kleine Zeile darüber
 * (Datum oder Bereich) und große Überschrift, wie auf der Trainingsseite.
 */
export function TabHeader({ eyebrow, title, action }: { eyebrow?: ReactNode; title: string; action?: ReactNode }) {
  return (
    <header className="flex items-end justify-between gap-4 pb-4 pt-4">
      <div className="min-w-0">
        {eyebrow ? <p className="text-sm font-semibold tracking-widest text-muted">{eyebrow}</p> : null}
        <h1 className="mt-1 text-4xl font-bold tracking-tight text-balance [overflow-wrap:anywhere]">{title}</h1>
      </div>
      {action ? <div className="flex shrink-0 items-center gap-2 pb-1">{action}</div> : null}
    </header>
  );
}

/** Platzhalter beim Laden. `withTitle={false}`, wenn die Überschrift bereits statisch steht. */
export function PageSkeleton({ withTitle = true }: { withTitle?: boolean }) {
  return (
    <div aria-busy="true" aria-label="Wird geladen" className={withTitle ? "animate-pulse space-y-4 pt-6" : "animate-pulse space-y-4"}>
      {withTitle ? <div className="h-8 w-40 rounded-lg bg-surface" /> : null}
      <div className="h-28 rounded-card bg-surface" />
      <div className="h-20 rounded-card bg-surface" />
      <div className="h-40 rounded-card bg-surface" />
    </div>
  );
}
