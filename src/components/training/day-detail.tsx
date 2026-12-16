"use client";

import { BatteryCharging, ChevronLeft, CircleHelp, Pencil, Share2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { SharePlanSheet } from "@/components/import/share-plan";
import { DeloadStartSheet } from "@/components/training/deload";
import { Menu, MenuButton, MenuLink } from "@/components/ui/menu";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";

/**
 * Tagesansicht eines Plantags als Vollbild über der Trainingsübersicht.
 * Öffnet ohne Serveranfrage (Inhalt ist schon gerendert) über `?tag=<id>` in der URL:
 * Zurück-Geste und Zurück-Taste schließen sie, ein geteilter Link öffnet sie direkt.
 */

const PARAM = "tag";
/** Tag, den wir selbst per pushState geöffnet haben: Schließen geht dann per history.back(). */
let pushedFor: string | null = null;

export function openDay(dayId: string) {
  pushedFor = dayId;
  window.history.pushState(null, "", `${window.location.pathname}?${PARAM}=${encodeURIComponent(dayId)}`);
}

function closeDay(dayId: string) {
  if (pushedFor === dayId) {
    pushedFor = null;
    window.history.back();
  } else {
    window.history.replaceState(null, "", window.location.pathname);
  }
}

/** Ganze Karte als Link: normaler Klick öffnet die Tagesansicht sofort, Strg/Cmd-Klick einen neuen Tab. */
export function OpenDayLink({ dayId, className, children, label }: { dayId: string; className?: string; children: ReactNode; label?: string }) {
  return (
    <a
      href={`/training?${PARAM}=${encodeURIComponent(dayId)}`}
      aria-label={label}
      className={className}
      onClick={(e: MouseEvent<HTMLAnchorElement>) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        openDay(dayId);
      }}
    >
      {children}
    </a>
  );
}

function Panel({ dayId, title, menu, footer, children }: { dayId: string; title: string; menu?: ReactNode; footer?: ReactNode; children: ReactNode }) {
  const open = useSearchParams().get(PARAM) === dayId;
  const back = useRef<HTMLButtonElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  // Inhalt erst beim Öffnen einhängen (kleineres DOM auf der Übersicht) und nach dem Zuklappen wieder entfernen.
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  const show = open || mounted;

  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const prev = root.style.overflow;
    root.style.overflow = "hidden";
    scroller.current?.scrollTo({ top: 0 });
    back.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      // Ein offenes Sheet (natives <dialog>) schließt zuerst sich selbst.
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) closeDay(dayId);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      root.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
    };
  }, [open, dayId]);

  return (
    <div
      role="dialog"
      aria-modal={open || undefined}
      aria-label={title}
      inert={!open}
      onTransitionEnd={(e) => {
        if (!open && e.target === e.currentTarget && e.propertyName === "transform") {
          setMounted(false);
          setScrolled(false);
        }
      }}
      className={cn(
        "fixed inset-0 z-50 flex flex-col bg-bg transition-[transform,visibility] duration-200 ease-out motion-reduce:transition-none",
        open ? "visible translate-x-0" : "invisible translate-x-full",
      )}
    >
      <header className={cn("flex items-center gap-1 px-2 pb-1 pt-[max(0.5rem,env(safe-area-inset-top))] transition-colors", scrolled && "border-b border-border bg-surface/95 backdrop-blur")}>
        <button
          ref={back}
          type="button"
          onClick={() => closeDay(dayId)}
          aria-label="Zurück zur Übersicht"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-text hover:bg-surface-2"
        >
          <ChevronLeft className="h-6 w-6" />
        </button>
        <p className={cn("min-w-0 flex-1 truncate text-[16px] font-semibold transition-opacity", scrolled ? "opacity-100" : "opacity-0")} aria-hidden>
          {title}
        </p>
        {show ? menu : null}
      </header>
      <div ref={scroller} onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 56)} className="mx-auto w-full max-w-2xl flex-1 overflow-y-auto overscroll-contain px-4 pb-6">
        {show ? children : null}
      </div>
      {footer && show ? (
        <div className="border-t border-border bg-surface/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
          <div className="mx-auto max-w-2xl">{footer}</div>
        </div>
      ) : null}
    </div>
  );
}

export function DayDetail(props: { dayId: string; title: string; menu?: ReactNode; footer?: ReactNode; children: ReactNode }) {
  // useSearchParams braucht eine Suspense-Grenze; im Browser liest es synchron, der Fallback erscheint dort nie.
  return (
    <Suspense fallback={null}>
      <Panel {...props} />
    </Suspense>
  );
}

/** Seltene Aktionen der Tagesansicht. Starten und Verschieben stehen sichtbar in der Ansicht selbst. */
export function DayMenu({
  planId,
  planName,
  dayIndex,
  dayName,
  canStartDeload,
}: {
  planId: string;
  planName: string;
  dayIndex: number;
  dayName: string;
  canStartDeload?: boolean;
}) {
  const [shareOpen, setShareOpen] = useState(false);
  const [deloadOpen, setDeloadOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  return (
    <>
      <Menu label={`Weitere Aktionen für ${dayName}`}>
        {(close) => (
          <>
            <MenuLink href={`/training/builder?plan=${planId}&day=${dayIndex}`} onSelect={close}>
              <Pencil className="h-4 w-4 text-muted" /> Tag im Plan bearbeiten
            </MenuLink>
            <MenuButton
              onClick={() => {
                close();
                setShareOpen(true);
              }}
            >
              <Share2 className="h-4 w-4 text-muted" /> Plan teilen
            </MenuButton>
            {canStartDeload ? (
              <MenuButton
                onClick={() => {
                  close();
                  setDeloadOpen(true);
                }}
              >
                <BatteryCharging className="h-4 w-4 text-muted" /> Entlastungswoche starten
              </MenuButton>
            ) : null}
            <MenuButton
              onClick={() => {
                close();
                setHelpOpen(true);
              }}
            >
              <CircleHelp className="h-4 w-4 text-muted" /> Hilfe
            </MenuButton>
          </>
        )}
      </Menu>
      <SharePlanSheet planId={planId} planName={planName} open={shareOpen} onClose={() => setShareOpen(false)} />
      {canStartDeload ? <DeloadStartSheet open={deloadOpen} onClose={() => setDeloadOpen(false)} /> : null}
      <Sheet open={helpOpen} onClose={() => setHelpOpen(false)} title="So funktioniert die Tagesansicht">
        <ul className="space-y-3 text-[14px]">
          <li>
            <span className="font-semibold">Starten</span> legt das Training mit allen Übungen dieses Tags an. Vorgeschlagene Gewichte stammen aus deinem letzten
            Training und der Progressionsempfehlung; du kannst jeden Wert überschreiben.
          </li>
          <li>
            <span className="font-semibold">Muskelkarte:</span> Grün sind die Hauptmuskeln, hellgrün mitbeanspruchte Muskeln. Die Zahl ist die Satzzahl, Sätze als
            Hilfsmuskel zählen halb.
          </li>
          <li>
            <span className="font-semibold">Verschieben oder überspringen</span> gilt nur für diese Woche. Dein Plan bleibt unverändert.
          </li>
          <li>
            <span className="font-semibold">Tag im Plan bearbeiten</span> ändert den Plan für künftige Trainings. Abgeschlossene Trainings bleiben, wie sie waren.
          </li>
        </ul>
      </Sheet>
    </>
  );
}
