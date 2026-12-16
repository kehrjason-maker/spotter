"use client";

import { X } from "lucide-react";
import { useRef, type PointerEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useModalDialog } from "./use-modal-dialog";

/** Ab dieser Strecke (px) oder Geschwindigkeit (px/ms) schließt ein nach unten gezogenes Sheet. */
const CLOSE_DISTANCE = 110;
const CLOSE_VELOCITY = 0.6;

/**
 * Modales Bottom-Sheet auf Basis von <dialog> (Fokusfalle, Escape, Screenreader).
 * Auf dem Handy lässt es sich am Griff bzw. an der Titelzeile nach unten ziehen und so schließen;
 * der Inhalt darunter scrollt normal.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  className,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Fixierter Bereich unten (z. B. Speichern), bleibt beim Scrollen sichtbar. */
  footer?: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const handleClose = useModalDialog(ref, open, onClose);
  const drag = useRef<{ y: number; t: number; dy: number; id: number } | null>(null);

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button, a, input")) return;
    drag.current = { y: e.clientY, t: e.timeStamp, dy: 0, id: e.pointerId };
    e.currentTarget.setPointerCapture(e.pointerId);
    if (panel.current) panel.current.style.transition = "none";
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId || !panel.current) return;
    d.dy = Math.max(0, e.clientY - d.y);
    panel.current.style.transform = d.dy ? `translate3d(0, ${d.dy}px, 0)` : "";
  };
  const onUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d || !panel.current) return;
    const velocity = d.dy / Math.max(1, e.timeStamp - d.t);
    const el = panel.current;
    el.style.transition = "transform 180ms cubic-bezier(0.2, 0, 0, 1)";
    if (d.dy > CLOSE_DISTANCE || (d.dy > 24 && velocity > CLOSE_VELOCITY)) {
      el.style.transform = "translate3d(0, 100%, 0)";
      setTimeout(() => {
        el.style.transition = "";
        el.style.transform = "";
        onClose();
      }, 170);
    } else {
      el.style.transform = "";
    }
  };

  return (
    <dialog
      ref={ref}
      onClose={handleClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      aria-label={title}
      className={cn(
        "m-0 mt-auto max-h-[88dvh] w-full max-w-none overflow-visible bg-transparent p-0 text-text backdrop:bg-black/60 md:m-auto md:max-w-lg",
        className,
      )}
    >
      {open ? (
        <div ref={panel} className="sheet-panel flex max-h-[88dvh] flex-col rounded-t-2xl bg-surface md:rounded-2xl">
          <div
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            className="shrink-0 touch-none select-none"
          >
            <div className="flex justify-center pt-2 md:hidden" aria-hidden>
              <span className="h-1 w-9 rounded-full bg-border" />
            </div>
            <div className="flex items-center gap-3 border-b border-border px-4 pb-3 pt-2 md:pt-3">
              <h2 className="min-w-0 flex-1 truncate text-base font-semibold">{title}</h2>
              <button type="button" onClick={onClose} aria-label="Schließen" className="grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-surface-2">
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
          <div className={cn("overflow-y-auto overscroll-contain px-4 pt-3", footer ? "pb-4" : "pb-[calc(env(safe-area-inset-bottom)+16px)]")}>{children}</div>
          {footer ? <div className="shrink-0 border-t border-border px-4 pb-[calc(env(safe-area-inset-bottom)+12px)] pt-3">{footer}</div> : null}
        </div>
      ) : null}
    </dialog>
  );
}
