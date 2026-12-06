"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, SectionTitle } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import type { PlanChange } from "@/lib/domain/training/adopt";
import { adoptWorkoutChanges } from "@/server/plan-actions";

/**
 * Abweichungen des Trainings vom Plan. Übernommen wird nur, was der Nutzer auswählt –
 * als neue Planversion; frühere Trainings bleiben unverändert.
 */
export function AdoptChanges({ sessionId, dayName, planVersion, changes }: { sessionId: string; dayName: string; planVersion: number; changes: PlanChange[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(changes.map((c) => c.key)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const res = await adoptWorkoutChanges({ sessionId, keys: [...selected], expectedVersion: planVersion });
      if (res.ok) router.replace(`/training/history/${sessionId}?adopted=1`);
      else setError(res.message);
    } catch {
      setError("Keine Verbindung. Bitte versuche es erneut.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <SectionTitle>Abweichungen vom Plan</SectionTitle>
      <p className="text-sm text-muted">
        Du hast {changes.length === 1 ? "eine Sache" : `${changes.length} Dinge`} anders gemacht als in „{dayName}“ geplant.
      </p>
      {!open ? (
        <Button variant="secondary" size="sm" className="mt-3" onClick={() => setOpen(true)}>
          In den Plan übernehmen …
        </Button>
      ) : (
        <>
          <ul className="mt-3 space-y-1">
            {changes.map((c) => (
              <li key={c.key}>
                <label className="flex min-h-11 items-start gap-3 rounded-lg px-1 py-2 hover:bg-surface-2">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-5 w-5 accent-[var(--primary)]"
                    checked={selected.has(c.key)}
                    onChange={(e) =>
                      setSelected((p) => {
                        const n = new Set(p);
                        if (e.target.checked) n.add(c.key);
                        else n.delete(c.key);
                        return n;
                      })
                    }
                  />
                  <span className="text-[15px]">{c.text}</span>
                </label>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted">Dein Plan bekommt eine neue Version. Frühere Trainings und die Erledigungen dieser Woche bleiben erhalten.</p>
          {error ? <Notice tone="danger" className="mt-2">{error}</Notice> : null}
          <div className="mt-3 flex gap-2">
            <Button size="sm" disabled={busy || selected.size === 0} onClick={save}>
              {busy ? "Wird gespeichert …" : `${selected.size} übernehmen`}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
              Abbrechen
            </Button>
          </div>
        </>
      )}
    </Card>
  );
}
