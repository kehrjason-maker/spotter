"use client";

import { AlertTriangle, Camera, Check, ChevronDown, ImagePlus, Loader2, Mic, Plus, RotateCcw, Search, Send, Square, Trash2, Undo2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useModalDialog } from "@/components/ui/use-modal-dialog";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { cn } from "@/lib/cn";
import { formatDecimalDe, formatNumberDe } from "@/lib/dates";
import { searchBasicFoods } from "@/lib/domain/nutrition/basic-foods";
import { entriesFromMeal, type SavedMeal } from "@/lib/domain/nutrition/collections";
import { MEAL_LABELS_DE, MEAL_SLOTS, type DiaryEntry, type FoodItem, type MealSlot } from "@/lib/domain/nutrition/diary";
import { applyCorrection, parseCorrection } from "@/lib/domain/nutrition/meal-scan/correction";
import {
  addItem,
  answerQuestion,
  buildDraft,
  finalSnapshot,
  itemNutrients,
  portionChoices,
  removeItem,
  replaceFood,
  saveBlockers,
  setAmount,
  summarize,
  toCollectionItems,
  toDiaryEntries,
  type DraftItem,
  type MealDraft,
  type ResolvedFood,
} from "@/lib/domain/nutrition/meal-scan/draft";
import { findReference } from "@/lib/domain/nutrition/meal-scan/references";
import type { ScanResult } from "@/lib/domain/nutrition/meal-scan/schema";
import { appendTranscript, MEAL_TEXT_MAX, normalizeMealText } from "@/lib/domain/nutrition/meal-scan/text";
import { limitMessage, matchingSavedMeals } from "@/lib/domain/nutrition/meal-scan/usage";
import { parseDecimal } from "@/lib/domain/workout/session";
import { PhotoError, preparePhoto, type PreparedPhoto } from "@/lib/nutrition/meal-photo";
import { speechSupported, startDictation, type Dictation } from "@/lib/nutrition/speech";
import { saveEntries } from "@/lib/nutrition/store";
import { listCollections, saveCollection } from "@/server/collection-actions";
import { searchFoods } from "@/server/food-actions";
import { getMealScanStatus, interpretMealCorrection, markMealScanSaved, redeemMealScanCode, setMealScanConsent, type MealScanStatus } from "@/server/meal-scan-actions";

type Phase =
  | { kind: "loading" }
  | { kind: "unavailable"; reason: string }
  | { kind: "locked" }
  | { kind: "consent" }
  | { kind: "capture"; error?: string }
  | { kind: "preview" }
  | { kind: "analyzing" }
  | { kind: "failed"; message: string; retry: boolean }
  | { kind: "result"; scanId: string };

const newKey = () => crypto.randomUUID();

/** Erfassungsart: Foto der Mahlzeit oder gesprochene/getippte Beschreibung. */
export type ScanInput = "photo" | "voice";

/**
 * Essen fotografieren: Foto → KI erkennt Lebensmittel und Mengen → Spotter berechnet Nährwerte aus
 * Referenzdaten → Nutzer prüft/korrigiert → Einträge im Tagebuch (je Bestandteil ein Eintrag).
 * Das Foto bleibt im Browser und wird nach dem Schließen verworfen; an den Server geht nur eine
 * verkleinerte Kopie ohne Metadaten für die Dauer der Analyse.
 * Mit `input="voice"` beschreibt der Nutzer die Mahlzeit per Sprache (Spracherkennung des Browsers)
 * oder Text; danach gleicher Ablauf (KI erkennt Lebensmittel/Mengen, Spotter rechnet, Nutzer prüft).
 */
export function MealScanner({
  open,
  onClose,
  date,
  slot: initialSlot,
  label,
  onManual,
  onSaved,
  onCollect,
  input = "photo",
}: {
  open: boolean;
  input?: ScanInput;
  /** Ernährung 2.0: Ergebnis in die Auswahl übernehmen statt direkt einzutragen. */
  onCollect?: (entries: DiaryEntry[]) => void;
  onClose: () => void;
  date: string;
  slot: MealSlot;
  label: string | null;
  /** Alternative manuelle Erfassung (öffnet die manuelle Eingabe). */
  onManual: () => void;
  onSaved?: (entries: DiaryEntry[]) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const handleClose = useModalDialog(ref, open, onClose);
  return (
    <dialog ref={ref} onClose={handleClose} aria-label={input === "voice" ? "Essen einsprechen" : "Essen fotografieren"} className="m-0 h-dvh max-h-none w-full max-w-none bg-bg p-0 text-text backdrop:bg-black/70 md:m-auto md:h-[90dvh] md:max-w-lg md:rounded-2xl">
      {open ? <ScannerFlow input={input} date={date} initialSlot={initialSlot} label={label} onClose={() => ref.current?.close()} onManual={onManual} onSaved={onSaved} onCollect={onCollect} /> : null}
    </dialog>
  );
}

function ScannerFlow({
  input,
  date,
  initialSlot,
  label,
  onClose,
  onManual,
  onSaved,
  onCollect,
}: {
  date: string;
  initialSlot: MealSlot;
  label: string | null;
  onClose: () => void;
  onManual: () => void;
  onSaved?: (entries: DiaryEntry[]) => void;
  onCollect?: (entries: DiaryEntry[]) => void;
  input: ScanInput;
}) {
  const voice = input === "voice";
  const title = voice ? "Essen einsprechen" : "Essen fotografieren";
  const [text, setText] = useState("");
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [status, setStatus] = useState<MealScanStatus | null>(null);
  const [photos, setPhotos] = useState<PreparedPhoto[]>([]);
  const [draft, setDraft] = useState<MealDraft | null>(null);
  const abort = useRef<AbortController | null>(null);
  const requestKey = useRef<string>(newKey());
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const [adding, setAdding] = useState<"replace" | "second" | null>(null);

  useEffect(() => {
    let alive = true;
    getMealScanStatus()
      .then((s) => {
        if (!alive) return;
        if (!s) return setPhase({ kind: "unavailable", reason: "Bitte melde dich erneut an." });
        setStatus(s);
        setPhase(next(s));
      })
      .catch(() => alive && setPhase({ kind: "unavailable", reason: "Keine Verbindung. Die KI-Erfassung braucht Internet." }));
    return () => {
      alive = false;
      abort.current?.abort();
    };
  }, []);

  // Fotos nur im Speicher: beim Verlassen freigeben.
  useEffect(() => () => photos.forEach((p) => URL.revokeObjectURL(p.url)), [photos]);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const p = await preparePhoto(file);
      setPhotos((cur) => (adding === "second" && cur.length === 1 ? [cur[0], p] : [p]));
      // Neue Fotoauswahl = neue Analyse (eigener Schlüssel gegen Doppelanalysen).
      requestKey.current = newKey();
      setAdding(null);
      setPhase({ kind: "preview" });
    } catch (e) {
      setPhase({ kind: "capture", error: e instanceof PhotoError ? e.message : "Das Foto konnte nicht verarbeitet werden." });
    }
  };

  const pick = (source: "camera" | "gallery", mode: "replace" | "second" = "replace") => {
    setAdding(mode);
    (source === "camera" ? cameraInput : galleryInput).current?.click();
  };

  async function analyze(spoken?: string) {
    const description = voice ? normalizeMealText(spoken ?? text) : null;
    if ((voice ? !description : !photos.length) || phase.kind === "analyzing") return;
    const ctrl = new AbortController();
    abort.current = ctrl;
    setPhase({ kind: "analyzing" });
    const form = new FormData();
    form.set("requestKey", requestKey.current);
    if (description) form.set("text", description);
    else photos.forEach((p, i) => form.append("image", p.blob, `foto-${i + 1}.jpg`));
    try {
      const res = await fetch("/api/meal-scan", { method: "POST", body: form, signal: ctrl.signal });
      const body = (await res.json().catch(() => null)) as
        | { ok: true; scanId: string; scan: ScanResult; resolved: (ResolvedFood | null)[] }
        | { ok: false; code: string; message: string }
        | null;
      if (!body) throw new Error("Antwort ungültig");
      if (!body.ok) {
        if (body.code === "consent") return setPhase({ kind: "consent" });
        if (body.code === "locked") return setPhase({ kind: "locked" });
        // Bei endgültigen Fehlern neuen Schlüssel, damit ein neuer Versuch nicht als Duplikat gilt.
        if (body.code !== "busy" && body.code !== "duplicate") requestKey.current = newKey();
        return setPhase({ kind: "failed", message: body.message, retry: !["limit", "refused", "unavailable", "consent"].includes(body.code) });
      }
      if (!body.scan.isFood || !body.scan.items.length) {
        requestKey.current = newKey();
        return setPhase({
          kind: "failed",
          message: voice
            ? "In der Beschreibung wurde kein Essen erkannt. Nenne die Lebensmittel und wenn möglich die Menge, z. B. „zwei Eier und eine Scheibe Vollkornbrot“."
            : "Auf dem Foto wurde kein Essen erkannt. Bitte die Mahlzeit von schräg oben und gut beleuchtet aufnehmen.",
          retry: false,
        });
      }
      setStatus((s) => (s ? { ...s, used: s.used + 1 } : s));
      setDraft(buildDraft(body.scan, body.resolved, newKey));
      setPhase({ kind: "result", scanId: body.scanId });
    } catch (e) {
      if ((e as Error).name === "AbortError") {
        requestKey.current = newKey();
        return setPhase(voice ? { kind: "capture" } : { kind: "preview" });
      }
      setPhase({ kind: "failed", message: "Keine Verbindung. Die Analyse braucht Internet – du kannst das Essen auch manuell eintragen.", retry: true });
    } finally {
      abort.current = null;
    }
  }

  const header = (title: string, extra?: ReactNode) => (
    <div className="flex items-center gap-2 px-4 pb-2 pt-[calc(env(safe-area-inset-top)+12px)]">
      <h2 className="flex-1 text-[17px] font-semibold">{title}</h2>
      {extra}
      <button type="button" onClick={onClose} aria-label="Schließen" className="grid h-10 w-10 place-items-center rounded-full text-muted hover:bg-surface-2">
        <X className="h-5 w-5" />
      </button>
    </div>
  );

  const inputs = (
    <>
      {/* capture öffnet direkt die Kamera (Rückseite); die Berechtigung fragt das Betriebssystem ab. */}
      <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" aria-hidden tabIndex={-1} data-testid="meal-photo-camera" onChange={(e) => void onFile(e.target.files?.[0]).finally(() => (e.target.value = ""))} />
      <input ref={galleryInput} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" className="hidden" aria-hidden tabIndex={-1} data-testid="meal-photo-gallery" onChange={(e) => void onFile(e.target.files?.[0]).finally(() => (e.target.value = ""))} />
    </>
  );

  if (phase.kind === "loading")
    return (
      <div className="flex h-full flex-col">
        {header(title)}
        <div className="grid flex-1 place-items-center">
          <Loader2 className="h-6 w-6 animate-spin text-muted" aria-label="Lädt" />
        </div>
      </div>
    );

  if (phase.kind === "unavailable")
    return (
      <div className="flex h-full flex-col">
        {header(title)}
        <div className="space-y-4 px-4">
          <Notice tone="warning">{phase.reason}</Notice>
          <Button className="w-full" onClick={onManual}>
            Essen manuell eintragen
          </Button>
        </div>
      </div>
    );

  if (phase.kind === "locked")
    return (
      <div className="flex h-full flex-col">
        {header(title)}
        <UnlockStep
          voice={voice}
          onUnlocked={() => {
            const s = status ? { ...status, locked: false } : null;
            setStatus(s);
            setPhase(s ? next(s) : { kind: "consent" });
          }}
          onManual={onManual}
        />
      </div>
    );

  if (phase.kind === "consent")
    return (
      <div className="flex h-full flex-col">
        {header(title)}
        <ConsentStep
          voice={voice}
          provider={status?.provider ?? "KI-Anbieter"}
          onAccept={async (personalization) => {
            const res = await setMealScanConsent({ scan: true, personalization });
            if (res.ok) {
              setStatus((s) => (s ? { ...s, consent: true, personalization } : s));
              setPhase({ kind: "capture" });
            }
            return res.ok;
          }}
          onDecline={onManual}
        />
      </div>
    );

  if (phase.kind === "result" && draft)
    return (
      <ResultView
        draft={draft}
        setDraft={setDraft}
        photo={photos[0] ?? null}
        voice={voice}
        scanId={phase.scanId}
        date={date}
        initialSlot={initialSlot}
        label={label}
        header={header}
        onRetake={() => {
          setDraft(null);
          setPhotos([]);
          // Beim Einsprechen bleibt der Text zum Ergänzen stehen.
          requestKey.current = newKey();
          setPhase({ kind: "capture" });
        }}
        collect={onCollect}
        onSaved={(entries) => {
          onSaved?.(entries);
          onClose();
        }}
      />
    );

  const remaining = status ? Math.max(0, status.limit - status.used) : null;
  // Tageslimit (Foto und Sprache zählen zusammen): gar nicht erst aufnehmen lassen.
  if (remaining === 0 && phase.kind === "capture")
    return (
      <div className="flex h-full flex-col">
        {header(title)}
        <div className="grid flex-1 place-items-center px-4 pb-[calc(env(safe-area-inset-bottom)+16px)]" data-testid="meal-scan-limit">
          <div className="w-full max-w-sm space-y-3 text-center">
            <p className="text-[15px] font-medium">Tageslimit erreicht</p>
            <p className="text-sm text-muted">{limitMessage(status!.limit)}</p>
            <Button size="lg" onClick={onManual}>
              Manuell eintragen
            </Button>
          </div>
        </div>
      </div>
    );
  if (voice)
    return (
      <div className="flex h-full flex-col">
        {header(title)}
        <VoiceStep
          text={text}
          setText={(t) => {
            setText(t);
            // Geänderte Beschreibung = neue Analyse (eigener Schlüssel gegen Doppelanalysen).
            requestKey.current = newKey();
            if (phase.kind === "failed") setPhase({ kind: "capture" });
          }}
          analyzing={phase.kind === "analyzing"}
          error={phase.kind === "failed" ? phase.message : null}
          remaining={remaining}
          limit={status?.limit ?? null}
          onAnalyze={(t) => void analyze(t)}
          onCancel={() => abort.current?.abort()}
          onManual={onManual}
        />
      </div>
    );
  return (
    <div className="flex h-full flex-col">
      {inputs}
      {header(title)}
      <div className="flex min-h-0 flex-1 flex-col px-4 pb-[calc(env(safe-area-inset-bottom)+16px)]">
        {phase.kind === "capture" ? (
          <>
            <div className="grid flex-1 place-items-center">
              <div className="w-full max-w-sm space-y-3 text-center">
                <div className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-primary-soft text-primary">
                  <Camera className="h-9 w-9" aria-hidden />
                </div>
                <p className="text-[15px] font-medium">Mahlzeit von schräg oben fotografieren</p>
                <p className="text-sm text-muted">Ganzer Teller im Bild, gutes Licht. Besteck oder eine Packung daneben hilft bei der Mengenschätzung.</p>
                {phase.error ? <Notice tone="danger">{phase.error}</Notice> : null}
              </div>
            </div>
            <div className="space-y-2">
              <Button size="lg" onClick={() => pick("camera")}>
                <Camera className="h-5 w-5" /> Foto aufnehmen
              </Button>
              <Button size="lg" variant="secondary" onClick={() => pick("gallery")}>
                <ImagePlus className="h-5 w-5" /> Aus Galerie wählen
              </Button>
              <button type="button" onClick={onManual} className="h-11 w-full text-sm text-muted hover:text-text">
                Lieber manuell eintragen
              </button>
              {remaining !== null ? (
                <p className="text-center text-[12px] text-muted">
                  Heute noch {remaining} von {status!.limit} KI-Erfassungen
                </p>
              ) : null}
            </div>
          </>
        ) : (
          <>
            <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl bg-surface">
              {/* eslint-disable-next-line @next/next/no-img-element -- lokales Objekt-URL, keine Optimierung möglich */}
              {photos[0] ? <img src={photos[0].url} alt="Foto der Mahlzeit" className="h-full w-full object-contain" /> : null}
              {photos[1] ? (
                // eslint-disable-next-line @next/next/no-img-element -- lokales Objekt-URL
                <img src={photos[1].url} alt="Zweites Foto" className="absolute bottom-3 right-3 h-24 w-24 rounded-xl border-2 border-bg object-cover" />
              ) : null}
              {phase.kind === "analyzing" ? (
                <div className="absolute inset-0 grid place-items-center bg-black/45 text-white" role="status">
                  <div className="flex flex-col items-center gap-2">
                    <Loader2 className="h-7 w-7 animate-spin" aria-hidden />
                    <p className="text-[15px] font-medium">Erkenne Lebensmittel …</p>
                  </div>
                </div>
              ) : null}
            </div>
            <div className="space-y-2 pt-3">
              {phase.kind === "failed" ? <Notice tone="warning">{phase.message}</Notice> : null}
              {phase.kind === "analyzing" ? (
                <Button size="lg" variant="secondary" onClick={() => abort.current?.abort()}>
                  Abbrechen
                </Button>
              ) : (
                <>
                  {phase.kind !== "failed" || phase.retry ? (
                    <Button size="lg" onClick={() => void analyze()}>
                      {phase.kind === "failed" ? "Erneut versuchen" : "Analysieren"}
                    </Button>
                  ) : null}
                  <div className="grid grid-cols-2 gap-2">
                    <Button variant="secondary" onClick={() => pick("camera")}>
                      <RotateCcw className="h-4 w-4" /> Neu aufnehmen
                    </Button>
                    {photos.length === 1 ? (
                      <Button variant="secondary" onClick={() => pick("camera", "second")}>
                        <Plus className="h-4 w-4" /> 2. Blickwinkel
                      </Button>
                    ) : (
                      <Button variant="secondary" onClick={() => setPhotos((p) => p.slice(0, 1))}>
                        2. Foto entfernen
                      </Button>
                    )}
                  </div>
                  {phase.kind === "failed" ? (
                    <Button variant="ghost" className="w-full" onClick={onManual}>
                      Manuell eintragen
                    </Button>
                  ) : (
                    <p className="text-center text-[12px] text-muted">Ein zweites Foto von der Seite kann die Mengenschätzung verbessern (optional).</p>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function next(s: MealScanStatus): Phase {
  if (s.locked) return { kind: "locked" };
  if (!s.available) return { kind: "unavailable", reason: s.reason ?? "Nicht verfügbar." };
  return s.consent ? { kind: "capture" } : { kind: "consent" };
}

function VoiceStep({
  text,
  setText,
  analyzing,
  error,
  remaining,
  limit,
  onAnalyze,
  onCancel,
  onManual,
}: {
  text: string;
  setText: (t: string) => void;
  analyzing: boolean;
  error: string | null;
  remaining: number | null;
  limit: number | null;
  /** Mit Text: direkt nach dem Diktat analysieren (Zustand ist dann evtl. noch nicht aktualisiert). */
  onAnalyze: (text?: string) => void;
  onCancel: () => void;
  onManual: () => void;
}) {
  const [listening, setListening] = useState(false);
  const [speechError, setSpeechError] = useState<string | null>(null);
  // Erst nach dem Laden prüfen (Server kennt den Browser nicht).
  const [supported, setSupported] = useState<boolean | null>(null);
  const dictation = useRef<Dictation | null>(null);
  const analyzeOnEnd = useRef(false);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const valid = normalizeMealText(text) !== null;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Browserfähigkeit ist erst im Client bekannt
    setSupported(speechSupported());
    return () => dictation.current?.abort();
  }, []);

  const start = () => {
    setSpeechError(null);
    analyzeOnEnd.current = false;
    const base = text;
    const d = startDictation({
      onText: (t) => setText(appendTranscript(base, t)),
      onEnd: (spoken) => {
        dictation.current = null;
        setListening(false);
        const full = appendTranscript(base, spoken);
        setText(full);
        // Nur nach Tippen auf „Fertig“ automatisch weiter; endet die Erkennung von selbst (Pause), erst prüfen lassen.
        if (analyzeOnEnd.current && normalizeMealText(full)) onAnalyze(full);
        analyzeOnEnd.current = false;
      },
      onError: (msg) => setSpeechError(msg),
    });
    if (!d) {
      setListening(false);
      return;
    }
    dictation.current = d;
    setListening(true);
  };

  const finish = () => {
    analyzeOnEnd.current = true;
    dictation.current?.stop();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-[calc(env(safe-area-inset-bottom)+16px)]">
      <div className="flex flex-1 flex-col items-center justify-center gap-4 py-4">
        {supported ? (
          <>
            <button
              type="button"
              onClick={listening ? finish : start}
              disabled={analyzing}
              aria-pressed={listening}
              aria-label={listening ? "Fertig, Aufnahme beenden" : "Spracheingabe starten"}
              data-testid="voice-mic"
              className={cn(
                "relative grid h-24 w-24 place-items-center rounded-full transition-colors disabled:opacity-50",
                listening ? "bg-primary text-on-primary" : "bg-primary-soft text-primary",
              )}
            >
              {listening ? <span className="absolute inset-0 animate-ping rounded-full bg-primary/30" aria-hidden /> : null}
              {listening ? <Square className="relative h-8 w-8" aria-hidden /> : <Mic className="h-10 w-10" aria-hidden />}
            </button>
            <p className="text-center text-[15px] font-medium" role="status">
              {listening ? "Ich höre zu … tippe auf Fertig" : "Tippen und sagen, was du isst"}
            </p>
          </>
        ) : supported === false ? (
          <p className="text-center text-sm text-muted">Dieser Browser bietet keine eingebaute Spracherkennung. Tippe ins Textfeld und nutze das Mikrofon deiner Tastatur zum Diktieren.</p>
        ) : null}
        <p className="text-center text-sm text-muted">Am besten mit Menge, z. B. „200 g Reis mit Hähnchen und ein Glas Apfelschorle“.</p>
      </div>

      <div className="space-y-2">
        <label className="block text-sm font-medium" htmlFor="meal-voice-text">
          {listening ? "Erkannter Text" : "Deine Beschreibung (änderbar)"}
        </label>
        <textarea
          ref={textarea}
          id="meal-voice-text"
          data-testid="voice-text"
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, MEAL_TEXT_MAX))}
          readOnly={listening || analyzing}
          rows={3}
          maxLength={MEAL_TEXT_MAX}
          placeholder="z. B. zwei Eier und eine Scheibe Vollkornbrot"
          className="w-full resize-none rounded-xl border border-border bg-surface px-3 py-2.5 text-[16px] outline-none focus:border-primary"
        />
        {speechError ? <Notice tone="warning">{speechError}</Notice> : null}
        {error ? <Notice tone="warning">{error}</Notice> : null}
        {analyzing ? (
          <>
            <p className="flex items-center justify-center gap-2 py-1 text-[15px] font-medium" role="status">
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> Erkenne Lebensmittel …
            </p>
            <Button size="lg" variant="secondary" onClick={onCancel}>
              Abbrechen
            </Button>
          </>
        ) : listening ? (
          <Button size="lg" onClick={finish}>
            <Check className="h-5 w-5" /> Fertig
          </Button>
        ) : (
          <>
            <Button size="lg" disabled={!valid} onClick={() => onAnalyze()}>
              Analysieren
            </Button>
            {text ? (
              <button type="button" onClick={() => { setText(""); textarea.current?.focus(); }} className="h-10 w-full text-sm text-muted hover:text-text">
                Text löschen
              </button>
            ) : null}
            <button type="button" onClick={onManual} className="h-10 w-full text-sm text-muted hover:text-text">
              Lieber manuell eintragen
            </button>
          </>
        )}
        {remaining !== null && limit !== null && !analyzing ? (
          <p className="text-center text-[12px] text-muted">
            Heute noch {remaining} von {limit} KI-Erfassungen
          </p>
        ) : null}
      </div>
    </div>
  );
}

function UnlockStep({ voice, onUnlocked, onManual }: { voice: boolean; onUnlocked: () => void; onManual: () => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="flex min-h-0 flex-1 flex-col px-4 pb-[calc(env(safe-area-inset-bottom)+16px)]"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const res = await redeemMealScanCode(code).catch(() => ({ ok: false as const, message: "Keine Verbindung. Bitte erneut versuchen." }));
        setBusy(false);
        if (res.ok) onUnlocked();
        else setError(res.message);
      }}
    >
      <div className="flex-1 space-y-3 text-sm">
        <p className="text-[15px] font-medium">{voice ? "Sprach-Erfassung freischalten" : "Foto-Erfassung freischalten"}</p>
        <p className="text-muted">Die KI-Erkennung per Foto und Sprache ist in der Beta nur mit Freischaltcode verfügbar. Ohne Code kannst du Essen wie gewohnt suchen, scannen oder manuell eintragen.</p>
        <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Freischaltcode" aria-label="Freischaltcode" autoCapitalize="characters" autoComplete="off" className="uppercase" />
        {error ? <Notice tone="danger">{error}</Notice> : null}
      </div>
      <div className="space-y-2 pt-4">
        <Button size="lg" type="submit" disabled={busy || code.trim().length < 4}>
          Freischalten
        </Button>
        <Button size="lg" type="button" variant="ghost" onClick={onManual}>
          Essen manuell eintragen
        </Button>
      </div>
    </form>
  );
}

function ConsentStep({ voice, provider, onAccept, onDecline }: { voice: boolean; provider: string; onAccept: (personalization: boolean) => Promise<boolean>; onDecline: () => void }) {
  const [personal, setPersonal] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-[calc(env(safe-area-inset-bottom)+16px)]">
      <div className="flex-1 space-y-3 text-sm">
        <p className="text-[15px] font-medium">{voice ? "Bevor du deine erste Mahlzeit einsprichst" : "Bevor du das erste Foto analysierst"}</p>
        <ul className="list-disc space-y-1.5 pl-5 text-muted">
          {voice ? (
            <>
              <li>Die Spracherkennung macht dein Browser bzw. dein Gerät (je nach Gerät über Apple oder Google). Spotter erhält keine Tonaufnahme, nur den erkannten Text.</li>
              <li>Der Text wird an den KI-Anbieter {provider} übertragen und nur für diese Analyse verwendet.</li>
            </>
          ) : (
            <li>Das Foto wird verkleinert, ohne Metadaten (z. B. Ort) an den KI-Anbieter {provider} übertragen und nur für diese Analyse verwendet.</li>
          )}
          <li>Spotter speichert weder Foto noch Text. Gespeichert werden nur erkannte Lebensmittel, Mengen und Kosten der Analyse; den Verlauf kannst du im Profil löschen.</li>
          <li>Der Anbieter nutzt die Daten laut seinen Bedingungen für bezahlte API-Zugänge nicht zum Training seiner Modelle.</li>
          <li>Das Ergebnis ist eine Schätzung, keine Messung. Du prüfst es vor dem Speichern.</li>
        </ul>
        <label className="flex items-start gap-3 rounded-xl bg-surface p-3">
          <input type="checkbox" checked={personal} onChange={(e) => setPersonal(e.target.checked)} className="mt-0.5 h-5 w-5 accent-[var(--primary)]" />
          <span>
            <span className="block font-medium">Meine Gewohnheiten berücksichtigen</span>
            <span className="block text-muted">Häufige Lebensmittel, übliche Mengen und frühere Korrekturen werden als Hinweis mitgeschickt (keine Körper- oder Gesundheitswerte).</span>
          </span>
        </label>
        {error ? <Notice tone="danger">Speichern fehlgeschlagen. Bitte erneut versuchen.</Notice> : null}
      </div>
      <div className="space-y-2 pt-4">
        <Button
          size="lg"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(false);
            const ok = await onAccept(personal).catch(() => false);
            if (!ok) setError(true);
            setBusy(false);
          }}
        >
          Zustimmen und fortfahren
        </Button>
        <Button size="lg" variant="ghost" onClick={onDecline}>
          Nein, manuell eintragen
        </Button>
      </div>
    </div>
  );
}

// ───────────────────────── Ergebnis ─────────────────────────

const IDENT_TEXT = { certain: "Erkannt", likely: "Wahrscheinlich", uncertain: "Unsicher" } as const;

function badge(it: DraftItem): { text: string; tone: "ok" | "warn" | "muted" } {
  if (!it.food) return { text: "Keine Nährwerte", tone: "warn" };
  if (it.origin !== "ai") return { text: it.origin === "question" ? "Deine Angabe" : "Hinzugefügt", tone: "muted" };
  if (it.visibility === "assumed") return { text: "Angenommen", tone: "warn" };
  if (it.identification === "uncertain") return { text: IDENT_TEXT.uncertain, tone: "warn" };
  return { text: IDENT_TEXT[it.identification], tone: "ok" };
}

function sourceText(it: DraftItem): string | null {
  switch (it.match) {
    case "label":
      return "Nährwerte vom Etikett gelesen – bitte prüfen";
    case "barcode":
      return "Produkt per Barcode";
    case "database":
      return "Aus deiner Lebensmitteldatenbank";
    default:
      return null;
  }
}

function ResultView({
  draft,
  setDraft,
  photo,
  voice,
  scanId,
  date,
  initialSlot,
  label,
  header,
  onRetake,
  onSaved,
  collect,
}: {
  collect?: (entries: DiaryEntry[]) => void;
  draft: MealDraft;
  setDraft: (d: MealDraft) => void;
  photo: PreparedPhoto | null;
  voice: boolean;
  scanId: string;
  date: string;
  initialSlot: MealSlot;
  label: string | null;
  header: (title: string, extra?: ReactNode) => ReactNode;
  onRetake: () => void;
  onSaved: (entries: DiaryEntry[]) => void;
}) {
  const [history, setHistory] = useState<MealDraft[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [picker, setPicker] = useState<{ mode: "add" } | { mode: "replace"; key: string } | null>(null);
  const [slot, setSlot] = useState<MealSlot>(initialSlot);
  const [busy, setBusy] = useState<"save" | "template" | null>(null);
  const [message, setMessage] = useState<{ tone: "success" | "danger" | "neutral"; text: string } | null>(null);
  const [saved, setSaved] = useState<SavedMeal[]>([]);
  const s = useMemo(() => summarize(draft), [draft]);
  const blockers = saveBlockers(draft);
  const suggestions = useMemo(() => matchingSavedMeals(draft, saved), [draft, saved]);

  useEffect(() => {
    listCollections()
      .then((r) => r.ok && setSaved(r.meals))
      .catch(() => undefined);
  }, []);

  const change = (f: (d: MealDraft) => MealDraft) => {
    try {
      const next = f(draft);
      setHistory((h) => [...h.slice(-19), draft]);
      setDraft(next);
      setMessage(null);
    } catch (e) {
      setMessage({ tone: "danger", text: (e as Error).message });
    }
  };

  const meta = () => ({ date, slot, label: slot === "custom" ? label : null, now: new Date().toISOString(), id: () => crypto.randomUUID() });

  async function saveToDiary() {
    if (blockers.length) return setMessage({ tone: "danger", text: blockers[0] });
    setBusy("save");
    const entries = toDiaryEntries(draft, meta());
    if (collect) collect(entries);
    else saveEntries(entries);
    void markMealScanSaved({ scanId, final: finalSnapshot(draft) }).catch(() => undefined);
    if ("vibrate" in navigator) navigator.vibrate?.(10);
    onSaved(entries);
  }

  async function saveTemplate() {
    if (blockers.length) return setMessage({ tone: "danger", text: blockers[0] });
    setBusy("template");
    try {
      const res = await saveCollection({ kind: "meal", id: crypto.randomUUID(), name: draft.mealName, slot: slot === "custom" ? null : slot, items: toCollectionItems(draft) });
      setMessage(res.ok ? { tone: "success", text: `„${draft.mealName}“ als Vorlage gespeichert.` } : { tone: "danger", text: res.message });
    } catch {
      setMessage({ tone: "danger", text: "Keine Verbindung. Vorlagen speichern geht nur online." });
    } finally {
      setBusy(null);
    }
  }

  if (picker)
    return (
      <div className="flex h-full flex-col">
        {header(picker.mode === "add" ? "Lebensmittel hinzufügen" : "Lebensmittel austauschen")}
        <FoodPicker
          like={picker.mode === "replace" ? (draft.items.find((i) => i.key === picker.key)?.detectedName ?? null) : null}
          onCancel={() => setPicker(null)}
          onPick={(food) => {
            if (picker.mode === "replace") change((d) => replaceFood(d, picker.key, food));
            else {
              const k = crypto.randomUUID();
              change((d) => addItem(d, food, food.portions[0]?.grams ?? 100, k, { exact: false }));
              setOpen(k);
            }
            setPicker(null);
          }}
        />
      </div>
    );

  return (
    <div className="flex h-full flex-col">
      {header(
        "Ergebnis prüfen",
        history.length ? (
          <button
            type="button"
            onClick={() => {
              setDraft(history[history.length - 1]);
              setHistory((h) => h.slice(0, -1));
            }}
            className="inline-flex h-10 items-center gap-1 rounded-full px-3 text-sm text-muted hover:bg-surface-2"
          >
            <Undo2 className="h-4 w-4" /> Rückgängig
          </button>
        ) : null,
      )}
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-4">
        {/* Kopf: Foto, Name, Gesamt */}
        <section className="rounded-card bg-surface p-4" aria-label="Geschätzte Nährwerte">
          <div className="flex gap-3">
            {photo ? (
              // eslint-disable-next-line @next/next/no-img-element -- lokales Objekt-URL
              <img src={photo.url} alt="Foto der Mahlzeit" className="h-20 w-20 shrink-0 rounded-xl object-cover" />
            ) : null}
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-semibold">{draft.mealName}</p>
              <p className="mt-0.5 text-[12px] text-muted">{voice ? "Schätzung aus deiner Beschreibung, keine Messung" : "Schätzung aus dem Foto, keine Messung"}</p>
              <p className="mt-1.5 tabular">
                <span className="text-[28px] font-semibold leading-none" data-testid="scan-kcal">
                  {formatNumberDe(s.kcal)}
                </span>
                <span className="text-muted"> kcal</span>
              </p>
            </div>
          </div>
          {s.showRange ? (
            <p className="mt-3 text-sm tabular" data-testid="scan-range">
              Plausibler Bereich: {formatNumberDe(s.low)}–{formatNumberDe(s.high)} kcal
            </p>
          ) : null}
          {s.biggest ? <p className="text-[13px] text-muted">Größte Unsicherheit: {s.biggest.label}</p> : null}
          <dl className="mt-3 grid grid-cols-3 gap-2 text-center text-sm">
            <MacroTile label="Protein" value={s.nutrients.proteinG} />
            <MacroTile label="Kohlenhydrate" value={s.nutrients.carbsG} />
            <MacroTile label="Fett" value={s.nutrients.fatG} />
          </dl>
          {s.unknown.length ? (
            <p className="mt-2 flex gap-1.5 text-[13px] text-warning">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              {s.unknown.length === 1 ? "1 Bestandteil ohne Nährwerte ist nicht enthalten." : `${s.unknown.length} Bestandteile ohne Nährwerte sind nicht enthalten.`}
            </p>
          ) : null}
          {draft.notes.map((n) => (
            <p key={n} className="mt-1 text-[13px] text-muted">
              {n}
            </p>
          ))}
        </section>

        {/* Rückfragen zu verdeckten Zutaten */}
        {draft.questions.map((q, qi) => (
          <section key={q.question} className="rounded-card bg-surface p-3.5" aria-label="Rückfrage">
            <p className="text-[15px] font-medium">{q.question}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {q.options.map((o, oi) => (
                <button
                  key={o.label}
                  type="button"
                  aria-pressed={q.answer === oi}
                  onClick={() => change((d) => answerQuestion(d, qi, oi, () => crypto.randomUUID()))}
                  className={cn("h-10 rounded-full border px-3.5 text-sm", q.answer === oi ? "border-primary bg-primary-soft font-medium" : "border-border hover:bg-surface-2")}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </section>
        ))}

        {suggestions.map(({ meal }) => (
          <section key={meal.id} className="flex items-center gap-3 rounded-card bg-primary-soft p-3.5">
            <p className="min-w-0 flex-1 text-sm">
              Sieht aus wie deine gespeicherte Mahlzeit <span className="font-medium">„{meal.name}“</span>.
            </p>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                const entries = entriesFromMeal(meal, { ...meta() });
                if (collect) collect(entries);
                else saveEntries(entries);
                onSaved(entries);
              }}
            >
              Diese eintragen
            </Button>
          </section>
        ))}

        {/* Bestandteile */}
        <section aria-label="Erkannte Lebensmittel" className="rounded-card bg-surface">
          <ul className="divide-y divide-border">
            {draft.items.map((it) => (
              <ItemRow
                key={it.key}
                it={it}
                expanded={open === it.key}
                onToggle={() => setOpen((o) => (o === it.key ? null : it.key))}
                onAmount={(g, exact) => change((d) => setAmount(d, it.key, g, exact))}
                onRemove={() => change((d) => removeItem(d, it.key))}
                onReplace={() => setPicker({ mode: "replace", key: it.key })}
              />
            ))}
          </ul>
          <button type="button" onClick={() => setPicker({ mode: "add" })} className="flex h-12 w-full items-center gap-2 border-t border-border px-4 text-sm font-medium text-primary hover:bg-surface-2">
            <Plus className="h-4 w-4" /> Lebensmittel hinzufügen
          </button>
        </section>

        <CorrectionBox draft={draft} scanId={scanId} onApply={(d) => change(() => d)} />

        <p className="px-1 text-[12px] text-muted">
          Nährwerte berechnet Spotter aus Referenzdaten (USDA FoodData Central, deine Lebensmittel, Etiketten) und den geschätzten Mengen. {voice ? "Ohne genannte Menge nimmt die KI eine übliche Portion an; gesagte oder gewogene Mengen sind genauer." : "Eine Fotoschätzung kann deutlich abweichen; mit einer Waage gewogene Mengen sind genauer."}
        </p>
      </div>

      {/* Speichern */}
      <div className="space-y-2 border-t border-border bg-bg px-4 pb-[calc(env(safe-area-inset-bottom)+12px)] pt-3">
        {message ? <Notice tone={message.tone}>{message.text}</Notice> : blockers.length ? <p className="text-[13px] text-warning">{blockers[0]}</p> : null}
        <div className="flex gap-2">
          {collect ? null : (
          <Select value={slot} onChange={(e) => setSlot(e.target.value as MealSlot)} aria-label="Mahlzeit" className="w-[42%]">
            {MEAL_SLOTS.filter((x) => x !== "custom" || label).map((x) => (
              <option key={x} value={x}>
                {x === "custom" ? (label ?? MEAL_LABELS_DE.custom) : MEAL_LABELS_DE[x]}
              </option>
            ))}
          </Select>
          )}
          <Button className="flex-1" disabled={busy !== null || blockers.length > 0} onClick={() => void saveToDiary()}>
            <Check className="h-4 w-4" /> {collect ? "Zur Auswahl hinzufügen" : "Eintragen"}
          </Button>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" className="flex-1" disabled={busy !== null || blockers.length > 0} onClick={() => void saveTemplate()}>
            Als Vorlage speichern
          </Button>
          <Button variant="ghost" size="sm" className="flex-1" onClick={onRetake}>
            {voice ? "Neu beschreiben" : "Neues Foto"}
          </Button>
        </div>
      </div>
    </div>
  );
}

function MacroTile({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="rounded-xl bg-surface-2 p-2">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="font-semibold tabular">{value === null ? "–" : `${formatNumberDe(value)} g`}</dd>
    </div>
  );
}

function amountLabel(it: DraftItem): string {
  const unit = it.food?.basis === "100ml" ? "ml" : "g";
  if (it.exact) return `${formatDecimalDe(it.grams, 1)} ${unit}`;
  return `≈ ${formatDecimalDe(it.grams, 0)} ${unit} (${formatDecimalDe(it.low, 0)}–${formatDecimalDe(it.high, 0)})`;
}

function ItemRow({
  it,
  expanded,
  onToggle,
  onAmount,
  onRemove,
  onReplace,
}: {
  it: DraftItem;
  expanded: boolean;
  onToggle: () => void;
  onAmount: (g: number, exact: boolean) => void;
  onRemove: () => void;
  onReplace: () => void;
}) {
  const n = itemNutrients(it);
  const b = badge(it);
  const [raw, setRaw] = useState("");
  const [error, setError] = useState<string | null>(null);
  const choices = portionChoices(it);
  const src = sourceText(it);
  return (
    <li>
      <button type="button" onClick={onToggle} aria-expanded={expanded} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-2" aria-label={`${it.food?.name ?? it.detectedName} bearbeiten`}>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-medium">{it.food?.name ?? it.detectedName}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[13px] text-muted tabular">
            <span className={cn("rounded-full px-1.5 py-px text-[11px] font-medium", b.tone === "ok" ? "bg-primary-soft text-primary" : b.tone === "warn" ? "bg-warning-soft text-warning" : "bg-surface-2 text-muted")}>{b.text}</span>
            {amountLabel(it)}
            {n?.proteinG !== null && n?.proteinG !== undefined ? <span>· {formatNumberDe(n.proteinG, 1)} g P</span> : null}
          </span>
        </span>
        <span className="shrink-0 text-sm tabular">{n?.kcal !== null && n?.kcal !== undefined ? `${formatNumberDe(n.kcal)} kcal` : "–"}</span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted transition-transform", expanded && "rotate-180")} aria-hidden />
      </button>
      {expanded ? (
        <div className="space-y-3 px-4 pb-4">
          {it.food && it.food.name !== it.detectedName ? <p className="text-[13px] text-muted">Erkannt: {it.detectedName}</p> : null}
          {it.reasoning && !it.exact ? <p className="text-[13px] text-muted">{it.reasoning}</p> : null}
          {src ? <p className="text-[13px] text-muted">{src}</p> : null}
          {!it.food ? <Notice tone="warning">Zu „{it.detectedName}“ gibt es keine verlässlichen Nährwerte. Bitte ein passendes Lebensmittel wählen oder entfernen.</Notice> : null}
          {choices.length ? (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Portionsgröße">
              {choices.map((c) => (
                <button
                  key={c.label}
                  type="button"
                  aria-pressed={Math.abs(it.grams - c.grams) < 0.5}
                  onClick={() => onAmount(c.grams, false)}
                  className={cn("h-10 rounded-full border px-3.5 text-sm tabular", Math.abs(it.grams - c.grams) < 0.5 ? "border-primary bg-primary-soft font-medium" : "border-border hover:bg-surface-2")}
                >
                  {c.label} · {formatDecimalDe(c.grams, 0)} g
                </button>
              ))}
            </div>
          ) : null}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const v = parseDecimal(raw);
              if (!v || v <= 0) return setError("Bitte eine Menge in Gramm eingeben.");
              setError(null);
              setRaw("");
              onAmount(v, true);
            }}
          >
            <Input value={raw} onChange={(e) => setRaw(e.target.value)} inputMode="decimal" placeholder={`Gewogen? z. B. ${formatDecimalDe(Math.round(it.grams), 0)}`} aria-label={`Gewicht von ${it.food?.name ?? it.detectedName} in Gramm`} enterKeyHint="done" />
            <Button type="submit" variant="secondary">
              g setzen
            </Button>
          </form>
          {error ? <p className="text-sm text-danger">{error}</p> : null}
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" className="flex-1" onClick={onReplace}>
              <Search className="h-4 w-4" /> {it.food ? "Austauschen" : "Lebensmittel wählen"}
            </Button>
            <Button variant="danger" size="sm" className="flex-1" onClick={onRemove}>
              <Trash2 className="h-4 w-4" /> Entfernen
            </Button>
          </div>
        </div>
      ) : null}
    </li>
  );
}

/** Korrektur in eigenen Worten. Lokal verstanden → sofort; sonst einmalig per KI übersetzt. */
function CorrectionBox({ draft, scanId, onApply }: { draft: MealDraft; scanId: string; onApply: (d: MealDraft) => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ tone: "success" | "warning"; text: string } | null>(null);
  const ctx = { resolve: (t: string, like: string | null) => findReference(t, like), key: () => crypto.randomUUID() };

  async function submit() {
    const t = text.trim();
    if (t.length < 2 || busy) return;
    setBusy(true);
    setResult(null);
    try {
      let ops = parseCorrection(t);
      let out = ops ? applyCorrection(draft, ops, ctx) : null;
      if (!out || (out.failed.length && !out.applied.length)) {
        const meal = draft.items.map((i) => `- ${i.food?.name ?? i.detectedName}: ${Math.round(i.grams)} g`).join("\n");
        const res = await interpretMealCorrection({ scanId, text: t, meal });
        if (!res.ok) {
          setResult({ tone: "warning", text: res.message });
          return;
        }
        ops = res.ops;
        out = applyCorrection(draft, ops, ctx);
      }
      if (out.applied.length) {
        onApply(out.draft);
        setText("");
      }
      setResult({
        tone: out.failed.length ? "warning" : "success",
        text: [out.applied.length ? `Übernommen: ${out.applied.join(", ")}` : "", out.failed.length ? `Nicht möglich: ${out.failed.join(", ")}` : ""].filter(Boolean).join(". "),
      });
    } catch {
      setResult({ tone: "warning", text: "Keine Verbindung. Bitte direkt in der Liste ändern." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-2" aria-label="Korrektur in eigenen Worten">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Korrigieren, z. B. „200 g Reis“ oder „ohne Öl“" aria-label="Korrektur in eigenen Worten" maxLength={300} enterKeyHint="send" />
        <Button type="submit" variant="secondary" disabled={busy || text.trim().length < 2} aria-label="Korrektur anwenden">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </Button>
      </form>
      {result ? (
        <p className={cn("text-[13px]", result.tone === "success" ? "text-primary" : "text-warning")} role="status">
          {result.text}
        </p>
      ) : null}
    </section>
  );
}

/** Lebensmittel suchen: Referenzdaten sofort, eigene/gespeicherte Lebensmittel nach kurzer Pause. */
function FoodPicker({ like, onPick, onCancel }: { like: string | null; onPick: (f: FoodItem) => void; onCancel: () => void }) {
  const [q, setQ] = useState("");
  const [db, setDb] = useState<FoodItem[]>([]);
  const seq = useRef(0);
  const local = useMemo(() => (q.trim().length >= 2 ? searchBasicFoods(q.trim(), 8) : []), [q]);
  useEffect(() => {
    const query = q.trim();
    const n = ++seq.current;
    if (query.length < 2) return;
    const t = setTimeout(() => {
      searchFoods(query)
        .then((r) => n === seq.current && setDb(r.items.filter((f) => f.per100.kcal !== null)))
        .catch(() => undefined);
    }, 250);
    return () => clearTimeout(t);
  }, [q]);
  const items = q.trim().length >= 2 ? [...local, ...db].slice(0, 25) : [];
  return (
    <div className="flex min-h-0 flex-1 flex-col px-4 pb-[calc(env(safe-area-inset-bottom)+12px)]">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={like ? `Statt „${like}“ …` : "Lebensmittel suchen"} aria-label="Lebensmittel suchen" type="search" className="pl-9" autoFocus />
      </div>
      <ul className="mt-2 min-h-0 flex-1 divide-y divide-border overflow-y-auto">
        {items.map((f, i) => (
          <li key={`${f.id ?? f.name}-${i}`}>
            <button type="button" onClick={() => onPick(f)} className="flex w-full items-baseline gap-3 px-1 py-2.5 text-left hover:bg-surface-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px]">{f.name}</span>
                {f.brand ? <span className="block truncate text-[13px] text-muted">{f.brand}</span> : null}
              </span>
              <span className="shrink-0 text-[13px] text-muted tabular">{f.per100.kcal !== null ? `${formatNumberDe(f.per100.kcal)} kcal/100 ${f.basis === "100ml" ? "ml" : "g"}` : "–"}</span>
            </button>
          </li>
        ))}
      </ul>
      <Button variant="secondary" className="mt-2 w-full" onClick={onCancel}>
        Zurück
      </Button>
    </div>
  );
}

export type { DiaryEntry };
