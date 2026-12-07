"use client";

import { useEffect, useEffectEvent } from "react";

/**
 * Hinweis mit „Rückgängig“ statt Bestätigungsdialog: Die Aktion ist sofort ausgeführt,
 * bleibt aber einige Sekunden umkehrbar. Sitzt über der Tab-Leiste (Daumenbereich).
 */
export function UndoToast({ text, onUndo, onTimeout, ms = 6000 }: { text: string; onUndo: () => void; onTimeout: () => void; ms?: number }) {
  const expire = useEffectEvent(onTimeout);
  // Neuer Text = neue Aktion: Frist beginnt neu.
  useEffect(() => {
    const t = setTimeout(() => expire(), ms);
    return () => clearTimeout(t);
  }, [text, ms]);
  return (
    <div role="status" className="animate-toast fixed inset-x-4 bottom-[calc(var(--nav-h)+env(safe-area-inset-bottom)+12px)] z-40 mx-auto flex max-w-md items-center gap-3 rounded-xl border border-border bg-surface-2 px-4 py-2.5 shadow-lg md:bottom-6">
      <p className="min-w-0 flex-1 truncate text-sm">{text}</p>
      <button type="button" className="h-9 rounded-lg px-2 text-sm font-semibold text-primary hover:bg-surface" onClick={onUndo}>
        Rückgängig
      </button>
    </div>
  );
}
