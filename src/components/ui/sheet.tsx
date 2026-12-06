"use client";

import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

/** Modales Bottom-Sheet auf Basis von <dialog> (Fokusfalle, Escape, Screenreader). */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      aria-label={title}
      className="m-0 mt-auto max-h-[85dvh] w-full max-w-none rounded-t-2xl bg-surface p-0 text-text backdrop:bg-black/60 md:m-auto md:max-w-lg md:rounded-2xl"
    >
      {open ? (
        <div className="sheet-panel flex max-h-[85dvh] flex-col">
          <div className="flex items-center gap-3 border-b border-border px-4 py-3">
            <h2 className="flex-1 text-base font-semibold">{title}</h2>
            <button type="button" onClick={onClose} aria-label="Schließen" className="grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-surface-2">
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="overflow-y-auto px-4 pb-[calc(env(safe-area-inset-bottom)+16px)] pt-3">{children}</div>
        </div>
      ) : null}
    </dialog>
  );
}
