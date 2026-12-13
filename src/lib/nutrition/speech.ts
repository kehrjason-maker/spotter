/**
 * Diktat über die Spracherkennung des Browsers (Web Speech API).
 * Chrome/Android und Safari/iOS bieten sie als `webkitSpeechRecognition` an; die Erkennung läuft beim
 * Browser- bzw. Betriebssystemanbieter (Google bzw. Apple), Spotter erhält nur den erkannten Text.
 * Ohne Unterstützung (z. B. Firefox, manche iOS-Homescreen-Apps) bleibt das Textfeld; dort hilft die
 * Diktierfunktion der Tastatur.
 */

interface RecognitionAlternative {
  transcript: string;
}
interface RecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: RecognitionAlternative;
}
interface RecognitionEvent {
  readonly resultIndex: number;
  readonly results: { readonly length: number; [index: number]: RecognitionResult };
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionCtor = new () => Recognition;

function ctor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function speechSupported(): boolean {
  return ctor() !== null;
}

/** Verständliche Meldung je Fehlerart; null = kein echter Fehler (z. B. nichts gesagt, abgebrochen). */
export function speechErrorMessage(code: string): string | null {
  switch (code) {
    case "not-allowed":
      return "Kein Zugriff aufs Mikrofon. Erlaube den Zugriff in den Browser-Einstellungen oder tippe den Text ein.";
    case "service-not-allowed":
      return "Die Spracherkennung ist hier nicht verfügbar (auf dem iPhone muss Siri bzw. Diktieren aktiv sein). Du kannst das Mikrofon der Tastatur nutzen oder tippen.";
    case "audio-capture":
      return "Kein Mikrofon gefunden. Bitte den Text eintippen.";
    case "network":
      return "Die Spracherkennung braucht Internet. Bitte erneut versuchen oder tippen.";
    case "language-not-supported":
      return "Deutsch wird von der Spracherkennung dieses Browsers nicht unterstützt. Bitte tippen.";
    case "no-speech":
    case "aborted":
      return null;
    default:
      return "Die Spracherkennung hat nicht geklappt. Bitte erneut versuchen oder tippen.";
  }
}

export interface Dictation {
  stop(): void;
  abort(): void;
}

/**
 * Startet ein Diktat. `onText` erhält bei jedem Zwischenstand den gesamten bisher erkannten Text
 * (endgültig + vorläufig); `onEnd` den endgültigen Text, wenn die Erkennung endet.
 */
export function startDictation(handlers: { onText: (text: string) => void; onEnd: (finalText: string) => void; onError: (message: string) => void; lang?: string }): Dictation | null {
  const Ctor = ctor();
  if (!Ctor) return null;
  const rec = new Ctor();
  rec.lang = handlers.lang ?? "de-DE";
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  let finalText = "";
  let lastText = "";
  rec.onresult = (e) => {
    let interim = "";
    let finals = "";
    // Alle Ergebnisse neu zusammensetzen: robust gegenüber Browsern, die resultIndex unterschiedlich setzen.
    for (let i = 0; i < e.results.length; i++) {
      const r = e.results[i];
      const t = r[0]?.transcript ?? "";
      if (r.isFinal) finals += " " + t;
      else interim += " " + t;
    }
    finalText = finals.replace(/\s+/g, " ").trim();
    lastText = `${finals}${interim}`.replace(/\s+/g, " ").trim();
    handlers.onText(lastText);
  };
  rec.onerror = (e) => {
    const msg = speechErrorMessage(e.error);
    if (msg) handlers.onError(msg);
  };
  // Safari markiert Ergebnisse beim Stoppen nicht immer als endgültig: dann zählt der zuletzt gezeigte Text.
  rec.onend = () => handlers.onEnd(lastText || finalText);
  try {
    rec.start();
  } catch {
    handlers.onError("Die Spracherkennung konnte nicht starten. Bitte erneut versuchen oder tippen.");
    return null;
  }
  return { stop: () => rec.stop(), abort: () => rec.abort() };
}
