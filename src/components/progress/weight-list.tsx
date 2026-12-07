"use client";

import { Trash2 } from "lucide-react";
import { useOptimistic, useState, useTransition } from "react";
import { UndoToast } from "@/components/ui/undo-toast";
import { deleteWeight, logWeight } from "@/server/body-actions";

type Item = { id: string; date: string; label: string; weight: string };
const PAGE = 7;

/**
 * Gewichtseinträge, neueste zuerst. Löschen wirkt sofort (Eintrag verschwindet ohne Neuladen) und
 * ist 6 Sekunden umkehrbar; „Rückgängig“ speichert denselben Wert für dasselbe Datum erneut.
 */
export function WeightList({ items }: { items: Item[] }) {
  const [, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [visible, setVisible] = useState(PAGE);
  const [removed, setRemoved] = useState<Item | null>(null);
  const [list, hide] = useOptimistic(items, (cur, id: string) => cur.filter((i) => i.id !== id));

  function remove(i: Item) {
    setError(null);
    start(async () => {
      hide(i.id);
      const r = await deleteWeight(i.id);
      if (r.error) setError(r.error);
      else setRemoved(i);
    });
  }
  function undo(i: Item) {
    setRemoved(null);
    start(async () => {
      const fd = new FormData();
      fd.set("weightKg", i.weight);
      fd.set("measuredOn", i.date);
      const r = await logWeight(null, fd);
      if (r?.error) setError(`Wiederherstellen fehlgeschlagen: ${r.error}`);
    });
  }

  return (
    <>
      {error ? <p className="mb-2 text-sm text-danger" role="alert">{error}</p> : null}
      {list.length === 0 ? <p className="text-sm text-muted">Noch keine Einträge.</p> : null}
      <ul className="divide-y divide-border">
        {list.slice(0, visible).map((i) => (
          <li key={i.id} className="flex items-center justify-between py-1.5 text-sm">
            <span className="text-muted">{i.label}</span>
            <span className="flex items-center gap-1">
              <span className="font-medium tabular">{i.weight} kg</span>
              <button
                type="button"
                aria-label={`Eintrag vom ${i.label} löschen`}
                onClick={() => remove(i)}
                className="grid h-10 w-10 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-danger"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </span>
          </li>
        ))}
      </ul>
      {list.length > visible ? (
        <button type="button" onClick={() => setVisible((v) => v + 30)} className="mt-1 h-10 w-full rounded-lg text-sm font-medium text-primary hover:bg-surface-2">
          Ältere anzeigen ({list.length - visible})
        </button>
      ) : null}
      {removed ? <UndoToast text={`Gewicht vom ${removed.label} gelöscht`} onTimeout={() => setRemoved(null)} onUndo={() => undo(removed)} /> : null}
    </>
  );
}
