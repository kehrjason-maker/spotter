"use client";

import { Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { deleteWeight } from "@/server/body-actions";

export function WeightList({ items }: { items: { id: string; date: string; label: string; weight: string }[] }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      {error ? <p className="mb-2 text-sm text-danger">{error}</p> : null}
      <ul className="divide-y divide-border">
        {items.map((i) => (
          <li key={i.id} className="flex items-center justify-between py-2.5 text-sm">
            <span className="text-muted">{i.label}</span>
            <span className="flex items-center gap-2">
              <span className="font-medium tabular">{i.weight} kg</span>
              <button
                type="button"
                aria-label={`Eintrag vom ${i.label} löschen`}
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const r = await deleteWeight(i.id);
                    setError(r.error ?? null);
                  })
                }
                className="grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-danger"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
