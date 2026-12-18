"use client";

import { Check, ImagePlus, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { APP_VERSION_LABEL } from "@/lib/app-version";
import {
  areaFromPath,
  FEEDBACK_AREA_LABELS,
  FEEDBACK_AREAS,
  FEEDBACK_CATEGORIES,
  FEEDBACK_CATEGORY_LABELS,
  FEEDBACK_PLACEHOLDERS,
  type FeedbackArea,
  type FeedbackCategory,
  type TechInfo,
} from "@/lib/domain/feedback/feedback";
import { createClient } from "@/lib/supabase/client";
import { coarseAgent } from "@/lib/telemetry/sanitize";
import { reportClientError } from "@/lib/telemetry/client";
import { sendBetaFeedback } from "@/server/feedback-actions";

const MAX_EDGE = 1600;

/** Bild verkleinern und als JPEG neu kodieren: kleinere Datei, keine Standort-/Kameradaten (EXIF) im Upload. */
async function shrinkImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Bild konnte nicht verarbeitet werden"))), "image/jpeg", 0.82));
}

function collectTechInfo(): TechInfo {
  return {
    agent: coarseAgent(navigator.userAgent),
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    screen: `${screen.width}x${screen.height}`,
    pixelRatio: Math.round(window.devicePixelRatio * 100) / 100,
    standalone: window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true,
    online: navigator.onLine,
    language: navigator.language.slice(0, 20),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone.slice(0, 60),
    serviceWorker: Boolean(navigator.serviceWorker?.controller),
    colorScheme: document.documentElement.dataset.theme === "light" || (document.documentElement.dataset.theme === "system" && window.matchMedia("(prefers-color-scheme: light)").matches) ? "light" : "dark",
  };
}

type Phase = { kind: "idle" } | { kind: "busy"; step: string } | { kind: "sent" } | { kind: "error"; message: string };

/** „Feedback geben“: Kategorie, kurze Beschreibung, optional Details, Bereich, Screenshot und technische Angaben. */
export function FeedbackForm() {
  const [category, setCategory] = useState<FeedbackCategory>("bug");
  const [message, setMessage] = useState("");
  const [details, setDetails] = useState("");
  const [area, setArea] = useState<FeedbackArea | "">("");
  const [page, setPage] = useState<string | null>(null);
  const [shot, setShot] = useState<{ file: File; url: string } | null>(null);
  const [withTech, setWithTech] = useState(false);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const fileRef = useRef<HTMLInputElement>(null);

  // Vorauswahl aus dem Link (z. B. Fehlerseite → Fehler melden; Herkunftsseite → Bereich). Im Browser gelesen (Tab-Cache).
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const c = q.get("category");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- einmalige Vorauswahl aus der URL
    if (c && (FEEDBACK_CATEGORIES as readonly string[]).includes(c)) setCategory(c as FeedbackCategory);
    const from = q.get("from") ?? (document.referrer.startsWith(location.origin) ? document.referrer.slice(location.origin.length) : null);
    const path = from && from.startsWith("/") && !from.startsWith("/profile/feedback") ? from.split(/[?#]/)[0].slice(0, 200) : null;
    setPage(path);
    const a = areaFromPath(path);
    if (a) setArea(a);
  }, []);

  useEffect(() => () => (shot ? URL.revokeObjectURL(shot.url) : undefined), [shot]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (message.trim().length < 3) return setPhase({ kind: "error", message: "Bitte beschreibe das Problem kurz (mind. 3 Zeichen)." });
    try {
      let screenshotPath: string | null = null;
      if (shot) {
        setPhase({ kind: "busy", step: "Screenshot wird hochgeladen …" });
        const supabase = createClient();
        const { data } = await supabase.auth.getSession();
        const uid = data.session?.user.id;
        if (!uid) return setPhase({ kind: "error", message: "Bitte melde dich erneut an." });
        const blob = await shrinkImage(shot.file).catch(() => null);
        if (!blob) return setPhase({ kind: "error", message: "Das Bild konnte nicht gelesen werden. Wähle ein anderes Bild (PNG, JPEG oder WebP) oder sende ohne Screenshot." });
        const path = `${uid}/${crypto.randomUUID()}.jpg`;
        const up = await supabase.storage.from("feedback").upload(path, blob, { contentType: "image/jpeg", upsert: false });
        if (up.error) {
          reportClientError("feedback_failed", `upload ${up.error.message}`);
          return setPhase({ kind: "error", message: "Der Screenshot konnte nicht hochgeladen werden. Sende das Feedback ohne Bild oder versuche es erneut." });
        }
        screenshotPath = path;
      }
      setPhase({ kind: "busy", step: "Wird gesendet …" });
      const res = await sendBetaFeedback({
        category,
        message,
        details,
        area: area || null,
        page,
        techInfo: withTech ? collectTechInfo() : null,
        screenshotPath,
      });
      if (!res.ok) return setPhase({ kind: "error", message: res.message ?? "Senden fehlgeschlagen." });
      setPhase({ kind: "sent" });
    } catch {
      setPhase({ kind: "error", message: "Keine Verbindung. Deine Eingabe bleibt hier stehen, bitte später erneut senden." });
    }
  }

  if (phase.kind === "sent") {
    return (
      <div className="space-y-4" role="status">
        <div className="flex items-start gap-3 rounded-card bg-primary-soft p-4">
          <Check className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
          <div>
            <p className="font-medium">Danke, dein Feedback ist angekommen.</p>
            <p className="mt-1 text-sm text-muted">Es landet direkt in der Auswertung für die nächste Version.</p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button
            variant="secondary"
            onClick={() => {
              setMessage("");
              setDetails("");
              setShot(null);
              setPhase({ kind: "idle" });
            }}
          >
            Weiteres Feedback
          </Button>
          <Link href={page && page.startsWith("/") ? page : "/training"} className="inline-flex h-11 items-center rounded-xl px-4 text-sm font-medium text-muted hover:bg-surface-2">
            Zurück zur App
          </Link>
        </div>
      </div>
    );
  }

  const busy = phase.kind === "busy";
  return (
    <form className="space-y-5" onSubmit={submit} noValidate>
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">Worum geht es?</legend>
        <div className="grid gap-2" role="radiogroup" aria-label="Art des Feedbacks">
          {FEEDBACK_CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={category === c}
              onClick={() => setCategory(c)}
              className={
                category === c
                  ? "flex min-h-11 items-center justify-between rounded-xl border border-primary bg-primary-soft px-3 text-left text-[15px] font-medium"
                  : "flex min-h-11 items-center justify-between rounded-xl border border-border bg-surface-2 px-3 text-left text-[15px] text-muted"
              }
            >
              {FEEDBACK_CATEGORY_LABELS[c]}
              {category === c ? <Check className="h-4 w-4 text-primary" aria-hidden /> : null}
            </button>
          ))}
        </div>
      </fieldset>

      <Field label="Kurze Beschreibung" htmlFor="fb-message" hint={`${message.trim().length}/200`}>
        <Input id="fb-message" value={message} maxLength={200} onChange={(e) => setMessage(e.target.value)} placeholder={FEEDBACK_PLACEHOLDERS[category]} required />
      </Field>

      <Field label="Ausführliche Beschreibung" htmlFor="fb-details" optional hint="Was hast du gemacht, was hast du erwartet, was ist passiert?">
        <textarea
          id="fb-details"
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          rows={4}
          maxLength={4000}
          className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-[16px] focus:border-primary focus:outline-none"
        />
      </Field>

      <Field label="Betroffener Bereich" htmlFor="fb-area" optional>
        <Select id="fb-area" value={area} onChange={(e) => setArea(e.target.value as FeedbackArea | "")}>
          <option value="">Nicht angegeben</option>
          {FEEDBACK_AREAS.map((a) => (
            <option key={a} value={a}>
              {FEEDBACK_AREA_LABELS[a]}
            </option>
          ))}
        </Select>
      </Field>

      <div className="space-y-2">
        <p className="flex items-baseline justify-between text-sm font-medium">
          Screenshot <span className="text-xs font-normal text-muted">optional</span>
        </p>
        {shot ? (
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- lokale Vorschau (blob:) */}
            <img src={shot.url} alt="Ausgewählter Screenshot" className="h-20 w-auto rounded-lg border border-border object-cover" />
            <Button type="button" variant="ghost" size="sm" onClick={() => setShot(null)}>
              <X className="h-4 w-4" aria-hidden /> Entfernen
            </Button>
          </div>
        ) : (
          <Button type="button" variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
            <ImagePlus className="h-4 w-4" aria-hidden /> Bild auswählen
          </Button>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          aria-label="Screenshot auswählen"
          data-testid="feedback-screenshot"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            if (f.size > 15 * 1024 * 1024) return setPhase({ kind: "error", message: "Das Bild ist zu groß (höchstens 15 MB)." });
            setShot({ file: f, url: URL.createObjectURL(f) });
          }}
        />
        <p className="text-xs text-muted">Wird verkleinert und ohne Standort- oder Kameradaten gespeichert. Bitte keine Passwörter oder fremden Daten zeigen.</p>
      </div>

      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--primary)]" checked={withTech} onChange={(e) => setWithTech(e.target.checked)} />
        <span className="text-muted">
          Technische Angaben mitsenden: Gerätetyp und Browser (ohne Version), Bildschirmgröße, Sprache, Zeitzone, ob Spotter installiert ist und online war. Keine Trainings-, Körper- oder Ernährungsdaten.
        </span>
      </label>

      {phase.kind === "error" ? <Notice tone="danger">{phase.message}</Notice> : null}

      <div className="space-y-2">
        <Button type="submit" size="lg" disabled={busy}>
          {busy ? phase.step : "Feedback senden"}
        </Button>
        <p className="text-center text-xs text-muted">App-Version {APP_VERSION_LABEL} wird automatisch angehängt.</p>
      </div>
    </form>
  );
}
