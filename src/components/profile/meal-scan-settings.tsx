"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { deleteMealScanHistory, getMealScanStatus, setMealScanConsent, type MealScanStatus } from "@/server/meal-scan-actions";

/** Einwilligungen für die KI-Erfassung (Foto und Sprache) verwalten und den Scan-Verlauf löschen. */
export function MealScanSettings() {
  const [status, setStatus] = useState<MealScanStatus | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    getMealScanStatus()
      .then((s) => alive && setStatus(s))
      .catch(() => alive && setStatus(null));
    return () => {
      alive = false;
    };
  }, []);

  if (status === undefined) return <p className="text-sm text-muted">Lädt …</p>;
  if (status === null) return <p className="text-sm text-muted">Einstellungen konnten nicht geladen werden.</p>;

  async function update(scan: boolean, personalization: boolean) {
    const prev = status;
    // Sofort anzeigen, bei Fehler zurücksetzen.
    setStatus((s) => (s ? { ...s, consent: scan, personalization: scan && personalization } : s));
    setBusy(true);
    setMessage(null);
    const res = await setMealScanConsent({ scan, personalization }).catch(() => ({ ok: false }));
    setBusy(false);
    if (!res.ok) {
      setStatus(prev);
      setMessage("Speichern hat nicht geklappt. Bitte erneut versuchen.");
    }
  }

  return (
    <div className="space-y-3 text-[15px]">
      {status.locked ? <p className="text-sm text-muted">Noch nicht freigeschaltet. Einen Freischaltcode löst du oben unter „Mitgliedschaft“ ein.</p> : null}
      {!status.locked && !status.available && status.reason ? <p className="text-sm text-muted">{status.reason}</p> : null}
      <label className="flex items-start gap-3">
        <input type="checkbox" className="mt-1 h-5 w-5 accent-[var(--primary)]" checked={status.consent} disabled={busy} onChange={(e) => update(e.target.checked, status.personalization)} />
        <span>
          Fotos und Beschreibungen zur Analyse an den KI-Anbieter senden
          <span className="block text-sm text-muted">Nur beim Fotografieren oder Einsprechen einer Mahlzeit. Fotos (ohne Metadaten) und Text werden nicht gespeichert.</span>
        </span>
      </label>
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          className="mt-1 h-5 w-5 accent-[var(--primary)]"
          checked={status.personalization}
          disabled={busy || !status.consent}
          onChange={(e) => update(status.consent, e.target.checked)}
        />
        <span>
          Häufige Lebensmittel und frühere Korrekturen berücksichtigen
          <span className="block text-sm text-muted">Verbessert Vorschläge. Diese Daten werden nicht zum Training externer Modelle verwendet.</span>
        </span>
      </label>
      {status.available ? (
        <p className="text-sm text-muted tabular">
          Heute {status.used} von {status.limit} KI-Erfassungen genutzt (Foto und Sprache zusammen).
        </p>
      ) : null}
      <Button
        variant="secondary"
        size="sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const res = await deleteMealScanHistory().catch(() => ({ ok: false, deleted: 0 }));
          setBusy(false);
          setMessage(res.ok ? (res.deleted ? `${res.deleted} Analysen aus dem Verlauf gelöscht.` : "Kein Scan-Verlauf vorhanden.") : "Löschen hat nicht geklappt.");
        }}
      >
        Scan-Verlauf löschen
      </Button>
      <p className="text-[13px] text-muted">Einträge im Ernährungstagebuch bleiben erhalten.</p>
      {message ? (
        <p className="text-sm" role="status">
          {message}
        </p>
      ) : null}
    </div>
  );
}
