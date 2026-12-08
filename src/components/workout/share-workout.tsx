"use client";

import { Download, Loader2, Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { shareCardText, type ShareCard } from "@/lib/domain/workout/share-card";
import { renderShareImage } from "./share-image";

type State = { status: "rendering" } | { status: "ready"; file: File; url: string } | { status: "error" };

/** Trainingsbild (Story-Format) erzeugen, ansehen und teilen bzw. speichern. */
export function ShareWorkoutButton({ card }: { card: ShareCard }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" className="w-full" onClick={() => setOpen(true)}>
        <Share2 className="h-4 w-4" aria-hidden /> Als Bild teilen
      </Button>
      <ShareWorkoutSheet card={card} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function ShareWorkoutSheet({ card, open, onClose }: { card: ShareCard; open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Training teilen">
      {/* Inhalt wird nur bei geöffnetem Sheet eingehängt: jedes Öffnen erzeugt das Bild neu. */}
      <ShareWorkoutContent card={card} />
    </Sheet>
  );
}

function ShareWorkoutContent({ card }: { card: ShareCard }) {
  const [state, setState] = useState<State>({ status: "rendering" });
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    let url: string | null = null;
    renderShareImage(card)
      .then((blob) => {
        if (!alive) return;
        url = URL.createObjectURL(blob);
        setState({ status: "ready", file: new File([blob], card.fileName, { type: "image/png" }), url });
      })
      .catch(() => alive && setState({ status: "error" }));
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [card]);

  const ready = state.status === "ready" ? state : null;
  // Das Bild liegt beim Tippen bereits fertig vor: iOS erlaubt navigator.share nur direkt in der Nutzeraktion.
  const canShareFile = !!ready && typeof navigator !== "undefined" && typeof navigator.canShare === "function" && navigator.canShare({ files: [ready.file] });

  const save = () => {
    if (!ready) return;
    const a = document.createElement("a");
    a.href = ready.url;
    a.download = ready.file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const share = () => {
    if (!ready) return;
    setMessage(null);
    navigator.share({ files: [ready.file], title: card.title, text: shareCardText(card, appUrl()) }).catch((e: unknown) => {
      if (e instanceof DOMException && e.name === "AbortError") return;
      setMessage("Teilen hat nicht geklappt. Du kannst das Bild stattdessen speichern.");
    });
  };

  return (
    <div className="space-y-4">
      <div className="mx-auto aspect-[9/16] w-full max-w-[min(100%,calc(52dvh*9/16))] overflow-hidden rounded-2xl bg-bg ring-1 ring-border">
        {ready ? (
          // eslint-disable-next-line @next/next/no-img-element -- lokales Blob-Bild, keine Optimierung nötig
          <img src={ready.url} alt={`Trainingsbild: ${card.title}`} className="h-full w-full object-contain" />
        ) : state.status === "error" ? null : (
          <div className="grid h-full place-items-center text-muted" role="status">
            <span className="flex items-center gap-2 text-sm">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Bild wird erstellt …
            </span>
          </div>
        )}
      </div>
      {state.status === "error" ? <Notice tone="danger">Das Bild konnte auf diesem Gerät nicht erstellt werden.</Notice> : null}
      {message ? <Notice tone="warning">{message}</Notice> : null}
      {canShareFile ? (
        <div className="grid gap-2">
          <Button className="w-full" onClick={share}>
            <Share2 className="h-4 w-4" aria-hidden /> Teilen
          </Button>
          <Button variant="secondary" className="w-full" onClick={save}>
            <Download className="h-4 w-4" aria-hidden /> Bild speichern
          </Button>
        </div>
      ) : (
        <>
          <Button className="w-full" onClick={save} disabled={!ready}>
            <Download className="h-4 w-4" aria-hidden /> Bild speichern
          </Button>
          {ready ? (
            <p className="text-[13px] text-muted">
              Direktes Teilen wird von diesem Browser nicht unterstützt. Speichere das Bild und lade es z. B. in deiner Instagram-Story hoch.
            </p>
          ) : null}
        </>
      )}
      <p className="text-[12px] text-muted">
        Das Bild wird auf deinem Gerät erstellt. Es enthält nur, was du hier siehst: keine Körperdaten und nicht deinen Namen.
      </p>
    </div>
  );
}

/** Öffentliche Adresse der App (Site-URL, sonst die aktuell geöffnete). */
function appUrl(): string {
  return process.env.NEXT_PUBLIC_SITE_URL || window.location.origin;
}
