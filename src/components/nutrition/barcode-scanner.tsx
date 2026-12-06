"use client";

import { Flashlight, FlashlightOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { isValidBarcode } from "@/lib/domain/nutrition/off";

type Detector = { detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e"];

/**
 * Kamera-Scanner für EAN/UPC. Nutzt den eingebauten BarcodeDetector (Android Chrome), sonst
 * ZXing (iOS Safari, Desktop). Ein Code gilt erst, wenn er zweimal hintereinander gleich gelesen
 * wurde und die Prüfziffer stimmt. Ohne Kamera bleibt die manuelle Eingabe.
 */
export function BarcodeScanner({ onDetected }: { onDetected: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [torch, setTorch] = useState<{ on: boolean; track: MediaStreamTrack } | null>(null);
  const [manual, setManual] = useState("");
  const done = useRef(false);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopZxing: (() => void) | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let cancelled = false;
    let last = "";
    const accept = (raw: string) => {
      const code = raw.replace(/\D/g, "");
      // UPC-A wird als EAN-13 mit führender 0 geführt.
      const normalized = code.length === 12 ? `0${code}` : code;
      if (!isValidBarcode(normalized) || done.current) return;
      if (normalized !== last) {
        last = normalized;
        return;
      }
      done.current = true;
      if ("vibrate" in navigator) navigator.vibrate?.(80);
      onDetected(normalized);
    };

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("Dieser Browser erlaubt keinen Kamerazugriff. Gib den Barcode bitte unten ein.");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } }, audio: false });
      } catch (e) {
        const name = (e as DOMException).name;
        setError(
          name === "NotAllowedError"
            ? "Kamerazugriff wurde nicht erlaubt. Du kannst ihn in den Browser-Einstellungen erlauben oder den Barcode unten eingeben."
            : "Keine Kamera verfügbar. Gib den Barcode bitte unten ein.",
        );
        return;
      }
      if (cancelled || !video.current) return stream.getTracks().forEach((t) => t.stop());
      const v = video.current;
      v.srcObject = stream;
      await v.play().catch(() => {});
      const track = stream.getVideoTracks()[0];
      const caps = (track.getCapabilities?.() ?? {}) as { torch?: boolean };
      if (caps.torch) setTorch({ on: false, track });

      const Native = (window as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> } }).BarcodeDetector;
      const supported = Native ? await Native.getSupportedFormats?.().catch(() => []) : [];
      if (Native && supported?.includes("ean_13")) {
        const detector = new Native({ formats: FORMATS.filter((f) => supported.includes(f)) });
        timer = setInterval(async () => {
          if (v.readyState < 2) return;
          const hits = await detector.detect(v).catch(() => []);
          if (hits[0]) accept(hits[0].rawValue);
        }, 200);
        return;
      }
      const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([import("@zxing/browser"), import("@zxing/library")]);
      if (cancelled) return;
      const hints = new Map([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E]]]);
      const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 150 });
      const controls = await reader.decodeFromVideoElement(v, (result) => {
        if (result) accept(result.getText());
      });
      stopZxing = () => controls.stop();
    })();

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      stopZxing?.();
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onDetected]);

  return (
    <div className="space-y-3">
      {error ? (
        <p className="rounded-xl bg-surface-2 p-3 text-sm">{error}</p>
      ) : (
        <div className="relative overflow-hidden rounded-xl bg-black">
          <video ref={video} playsInline muted className="aspect-[4/3] w-full object-cover" aria-label="Kamerabild zum Scannen" />
          <div className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-primary/80" aria-hidden />
          {torch ? (
            <button
              type="button"
              onClick={async () => {
                const on = !torch.on;
                await torch.track.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] }).catch(() => {});
                setTorch({ ...torch, on });
              }}
              className="absolute right-2 top-2 grid h-10 w-10 place-items-center rounded-full bg-black/60 text-white"
              aria-label={torch.on ? "Licht aus" : "Licht an"}
              aria-pressed={torch.on}
            >
              {torch.on ? <FlashlightOff className="h-5 w-5" /> : <Flashlight className="h-5 w-5" />}
            </button>
          ) : null}
        </div>
      )}
      {!error ? <p className="text-[13px] text-muted">Barcode in den Rahmen halten. Bei schwachem Licht hilft die Taschenlampe (falls verfügbar).</p> : null}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const code = manual.replace(/\D/g, "");
          if (code) onDetected(code);
        }}
      >
        <Input value={manual} onChange={(e) => setManual(e.target.value)} inputMode="numeric" placeholder="Barcode eingeben" aria-label="Barcode eingeben" maxLength={14} />
        <Button type="submit" variant="secondary">
          Suchen
        </Button>
      </form>
    </div>
  );
}
