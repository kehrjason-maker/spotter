"use client";

import { MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Kontextmenü für seltene Aktionen (Exportieren, Duplizieren, Archivieren …).
 * Schließt bei Klick außerhalb, Escape und nach Auswahl. Einträge sind Links oder Buttons.
 */
export function Menu({ label, children, className }: { label: string; children: (close: () => void) => ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const [above, setAbove] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  // Versteckte Seiten (cacheComponents/<Activity>) dürfen kein offenes Menü behalten.
  useEffect(() => () => setOpen(false), []);
  return (
    <div ref={ref} className={cn("relative", className)}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          setAbove(rect.top > window.innerHeight - rect.bottom - 80);
          setOpen((o) => !o);
        }}
        className="grid h-10 w-10 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-text"
      >
        <MoreHorizontal className="h-5 w-5" />
      </button>
      {open ? (
        <div id={id} role="menu" className={cn("absolute right-0 z-30 max-h-[calc(50dvh-4.5rem)] min-w-52 overflow-y-auto rounded-xl border border-border bg-surface py-1 shadow-lg", above ? "bottom-11" : "top-11")}>
          {children(() => setOpen(false))}
        </div>
      ) : null}
    </div>
  );
}

const itemClass = "flex h-11 w-full items-center gap-2.5 px-3.5 text-left text-[15px] hover:bg-surface-2 disabled:opacity-50";

export function MenuLink({ href, children, download, onSelect }: { href: string; children: ReactNode; download?: boolean; onSelect?: () => void }) {
  if (download)
    return (
      <a role="menuitem" href={href} download className={itemClass} onClick={onSelect}>
        {children}
      </a>
    );
  return (
    <Link role="menuitem" href={href} className={itemClass} onClick={onSelect}>
      {children}
    </Link>
  );
}

export function MenuButton({ onClick, children, danger, disabled }: { onClick: () => void; children: ReactNode; danger?: boolean; disabled?: boolean }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} disabled={disabled} className={cn(itemClass, danger && "text-danger")}>
      {children}
    </button>
  );
}
