"use client";

import { useEffect, useRef, type RefObject } from "react";

/**
 * Steuert ein natives <dialog> als Modal über den `open`-Zustand.
 *
 * Mit `cacheComponents` hält Next.js verlassene Seiten per <Activity> versteckt am Leben und
 * räumt ihre Effekte auf. Ein offenes Modal bliebe dabei im Top-Layer und machte die nächste
 * Seite unbedienbar; beim Zurückkehren würde es nicht wieder geöffnet. Deshalb schließt das
 * Aufräumen den Dialog still (ohne `onClose`), und beim Wiedereinblenden öffnet der Effekt ihn
 * erneut, solange `open` gilt.
 *
 * Gibt den Handler für das `close`-Ereignis des Dialogs zurück.
 */
export function useModalDialog(ref: RefObject<HTMLDialogElement | null>, open: boolean, onClose: () => void): () => void {
  const silent = useRef(false);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
    return () => {
      if (d.open) {
        silent.current = true;
        d.close();
      }
    };
  }, [open, ref]);
  return () => {
    if (silent.current) {
      silent.current = false;
      return;
    }
    onClose();
  };
}
