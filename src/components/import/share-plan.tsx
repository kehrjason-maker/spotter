"use client";

import { Copy, Download, QrCode, Share2, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { createShare, listShares, revokeShare, type ShareRow } from "@/server/share-actions";

/** Plan teilen: Freigabelink erstellen, kopieren, nativ teilen, QR-Code, widerrufen, Datei-Export. */
export function SharePlanButton({ planId, planName }: { planId: string; planName: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        <Share2 className="h-4 w-4" /> Teilen
      </Button>
      <SharePlanSheet planId={planId} planName={planName} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** Teilen-Sheet, z. B. aus einem Kontextmenü geöffnet. */
export function SharePlanSheet({ planId, planName, open, onClose }: { planId: string; planName: string; open: boolean; onClose: () => void }) {
  const [shares, setShares] = useState<ShareRow[] | null>(null);
  const [includeNotes, setIncludeNotes] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    listShares(planId)
      .then((s) => alive && setShares(s))
      .catch(() => alive && setMessage("Freigaben konnten nicht geladen werden."));
    return () => {
      alive = false;
    };
  }, [open, planId]);

  return (
    <>
      <Sheet open={open} onClose={onClose} title="Plan teilen">
        <div className="space-y-4">
          <p className="text-[14px] text-muted">
            Wer den Link hat, sieht „{planName}“ auch ohne Spotter-Konto und kann ihn importieren. Geteilt wird nur der Plan: keine Trainingsgewichte, Körperdaten oder Trainingsverläufe. Spätere Änderungen am Plan sind im Link nicht enthalten.
          </p>
          <label className="flex items-start gap-3 rounded-xl bg-surface-2 p-3 text-[14px]">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--primary)]" checked={includeNotes} onChange={(e) => setIncludeNotes(e.target.checked)} />
            <span>
              Übungsnotizen mitteilen
              <span className="block text-[12px] text-muted">Standardmäßig aus, da Notizen privat sein können.</span>
            </span>
          </label>
          <Button
            className="w-full"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setMessage(null);
              try {
                const res = await createShare(planId, includeNotes);
                if (res.ok) setShares((s) => [res.share, ...(s ?? []).filter((x) => x.id !== res.share.id)]);
                else setMessage(res.message);
              } catch {
                setMessage("Keine Verbindung.");
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Wird erstellt …" : "Neuen Freigabelink erstellen"}
          </Button>
          {message ? <Notice tone="danger">{message}</Notice> : null}
          {shares === null ? <p className="text-sm text-muted">Lade Freigaben …</p> : null}
          {shares?.length ? (
            <div className="space-y-3">
              <p className="text-[13px] font-semibold uppercase tracking-wide text-muted">Aktive Links</p>
              {shares.map((s) => (
                <ShareItem key={s.id} share={s} planName={planName} onRevoked={() => setShares((list) => (list ?? []).filter((x) => x.id !== s.id))} />
              ))}
            </div>
          ) : shares ? (
            <p className="text-sm text-muted">Noch keine aktiven Freigaben.</p>
          ) : null}
          <a href={`/api/plan-export?plan=${planId}`} className="flex items-center justify-center gap-2 text-sm text-muted underline" download>
            <Download className="h-4 w-4" /> Als Datei exportieren (JSON)
          </a>
        </div>
      </Sheet>
    </>
  );
}

function ShareItem({ share, planName, onRevoked }: { share: ShareRow; planName: string; onRevoked: () => void }) {
  const [copied, setCopied] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  return (
    <div className="space-y-2 rounded-xl border border-border p-3">
      <input readOnly value={share.url} aria-label="Freigabelink" className="w-full truncate rounded-lg bg-surface-2 px-2 py-2 text-[13px]" onFocus={(e) => e.target.select()} />
      <p className="text-[12px] text-muted">
        Erstellt am {new Date(share.createdAt).toLocaleDateString("de-DE")} · {share.includeNotes ? "mit Notizen" : "ohne Notizen"}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="secondary"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(share.url);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            } catch {
              /* Zwischenablage nicht verfügbar: Link ist markierbar */
            }
          }}
        >
          <Copy className="h-4 w-4" /> {copied ? "Kopiert" : "Kopieren"}
        </Button>
        {canShare ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => navigator.share({ title: planName, text: `Trainingsplan „${planName}“ in Spotter`, url: share.url }).catch(() => undefined)}
          >
            <Share2 className="h-4 w-4" /> Teilen
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="secondary"
          aria-expanded={qr !== null}
          onClick={async () => {
            if (qr) return setQr(null);
            const QR = await import("qrcode");
            setQr(await QR.toString(share.url, { type: "svg", margin: 1, errorCorrectionLevel: "M" }));
          }}
        >
          <QrCode className="h-4 w-4" /> QR-Code
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setConfirm(true)}>
          <Trash2 className="h-4 w-4" /> Widerrufen
        </Button>
      </div>
      {qr ? (
        // SVG wird lokal aus dem eigenen Link erzeugt (keine Fremdinhalte)
        <div className="mx-auto w-48 rounded-lg bg-white p-2" aria-label="QR-Code des Freigabelinks" role="img" dangerouslySetInnerHTML={{ __html: qr }} />
      ) : null}
      {confirm ? (
        <Notice tone="warning" className="space-y-2">
          <p>Link widerrufen? Danach kann niemand den Plan über diesen Link mehr öffnen oder importieren. Bereits importierte Kopien bleiben bei den Empfängern.</p>
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => setConfirm(false)}>
              Abbrechen
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={async () => {
                const res = await revokeShare(share.id);
                if (res.ok) onRevoked();
              }}
            >
              Endgültig widerrufen
            </Button>
          </div>
        </Notice>
      ) : null}
    </div>
  );
}
