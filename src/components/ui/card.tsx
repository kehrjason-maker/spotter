import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/cn";
import type { ComponentProps, ReactNode } from "react";

export function Card({ className, ...props }: ComponentProps<"section">) {
  return <section className={cn("rounded-card bg-surface p-4", className)} {...props} />;
}

/** Überschrift eines Bereichs, im Stil der Trainingsseite (fett, normale Schreibung). */
export function SectionTitle({ children, action, className }: { children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("mb-3 flex items-center justify-between gap-3", className)}>
      <h2 className="min-w-0 text-lg font-bold tracking-tight [overflow-wrap:anywhere]">{children}</h2>
      {action}
    </div>
  );
}

/**
 * Weiterführender Link rechts neben einer Bereichsüberschrift („Meine Pläne ›“).
 * `quiet`: grau statt grün, wenn auf der Seite schon eine grüne Hauptaktion steht.
 */
export function SectionLink({ href, children, className, quiet }: { href: string; children: ReactNode; className?: string; quiet?: boolean }) {
  return (
    <Link
      href={href}
      className={cn("-my-2 flex min-h-11 shrink-0 items-center gap-1 text-sm font-medium", quiet ? "text-muted hover:text-text" : "text-primary", className)}
    >
      {children}
      <ChevronRight size={16} aria-hidden />
    </Link>
  );
}

/** Quadratische Symbolkachel vor Listeneinträgen (wie die Einheiten auf „Training“). */
export function IconTile({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary", className)} aria-hidden>{children}</span>;
}

/** Gruppierte Liste innerhalb einer Karte: abgesetzter Hintergrund, Trennlinien. */
export const listGroupClass = "divide-y divide-border overflow-hidden rounded-xl border border-border bg-bg";

/** Zeile einer gruppierten Liste (für Link oder <a>). */
export const listRowClass = "flex min-h-16 items-center gap-3 px-3 py-3 hover:bg-surface-2/60";

/** Inhalt einer Listenzeile: Symbol, Titel, Zusatz, Pfeil. */
export function ListRowContent({ icon, title, meta }: { icon: ReactNode; title: ReactNode; meta?: ReactNode }) {
  return (
    <>
      <IconTile>{icon}</IconTile>
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-semibold">{title}</span>
        {meta ? <span className="block text-[13px] text-muted">{meta}</span> : null}
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
    </>
  );
}

/** Eine Zeile einer gruppierten Liste als App-Link. */
export function ListRowLink({
  href,
  icon,
  title,
  meta,
  className,
  ...props
}: Omit<ComponentProps<typeof Link>, "title" | "children"> & { icon: ReactNode; title: ReactNode; meta?: ReactNode }) {
  return (
    <Link href={href} className={cn(listRowClass, className)} {...props}>
      <ListRowContent icon={icon} title={title} meta={meta} />
    </Link>
  );
}
