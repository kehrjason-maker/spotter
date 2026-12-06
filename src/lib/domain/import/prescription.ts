/**
 * Erkennt Satz-/Wiederholungsangaben in einer Textzeile (Deutsch/Englisch):
 * „3x8-12“, „3 × 10 @ RPE 8“, „4 Sätze · 6–10 Wiederholungen“, „3 sets of 12“, „RIR 2“,
 * „Pause: 2 Min. 30 Sek.“, „rest 90s“, „80 kg“, „2 Aufwärmsätze“, „Drop-Satz“, „bis zum Versagen“.
 * Was nicht erkannt wird, bleibt null.
 */

export interface ParsedPrescription {
  sets: number | null;
  repMin: number | null;
  repMax: number | null;
  rir: number | null;
  rpe: number | null;
  restSeconds: number | null;
  weightKg: number | null;
  warmupSets: number | null;
  dropSets: number;
  failure: boolean;
  durationSeconds: number | null;
  /** Rest der Zeile ohne erkannte Angaben (= Übungsname oder Notiz). */
  rest: string;
}

const LB_TO_KG = 0.45359237;

function num(s: string | undefined): number | null {
  if (s === undefined) return null;
  const n = Number(s.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/** Vereinheitlicht Sonderzeichen, damit die Muster einfach bleiben. */
export function canonicalLine(line: string): string {
  return line
    .replace(/ /g, " ")
    .replace(/[×✕✖]/g, "x")
    .replace(/[–—−]/g, "-")
    .replace(/[·•|]/g, " · ")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseRestSeconds(text: string): number | null {
  const t = text.toLowerCase();
  const mmss = t.match(/(\d{1,2}):(\d{2})\s*(min)?/);
  if (mmss) return Number(mmss[1]) * 60 + Number(mmss[2]);
  const m = t.match(/(\d+(?:[.,]\d+)?)\s*(?:min(?:uten|utes?)?\.?|m\b)/);
  const s = t.match(/(\d+)\s*(?:s\b|sek(?:unden)?\.?|sec(?:onds?)?\.?)/);
  if (!m && !s) {
    const bare = t.match(/(\d{2,3})\b/);
    return bare ? Number(bare[1]) : null;
  }
  return Math.round((m ? num(m[1])! * 60 : 0) + (s ? Number(s[1]) : 0));
}

export function parsePrescription(input: string): ParsedPrescription {
  let line = canonicalLine(input);
  const out: ParsedPrescription = {
    sets: null,
    repMin: null,
    repMax: null,
    rir: null,
    rpe: null,
    restSeconds: null,
    weightKg: null,
    warmupSets: null,
    dropSets: 0,
    failure: false,
    durationSeconds: null,
    rest: "",
  };
  const take = (re: RegExp, fn: (m: RegExpMatchArray) => void) => {
    const m = line.match(re);
    if (m) {
      fn(m);
      line = line.replace(m[0], " ");
    }
  };

  // Pause
  take(/\b(?:pause|rest|ruhe|satzpause)\s*:?\s*((?:\d{1,2}:\d{2}|\d+(?:[.,]\d+)?)\s*(?:min(?:uten|utes?)?\.?|m\b|s\b|sek(?:unden)?\.?|sec(?:onds?)?\.?)?(?:\s*\d+\s*(?:s\b|sek(?:unden)?\.?|sec(?:onds?)?\.?))?)/i, (m) => {
    out.restSeconds = parseRestSeconds(m[1]);
  });
  // Aufwärmsätze
  take(/\+?\s*(\d)\s*(?:aufwärm-?s[äa]tze?|aufw[äa]rmsatz|warm-?ups?(?:\s*sets?)?)/i, (m) => {
    out.warmupSets = Number(m[1]);
  });
  // Gewicht
  take(/(\d{1,3}(?:[.,]\d{1,2})?)\s*(kg|lbs?)\b/i, (m) => {
    const v = num(m[1])!;
    out.weightKg = /lb/i.test(m[2]) ? Math.round(v * LB_TO_KG * 2) / 2 : v;
  });
  // RIR / RPE
  take(/\brir\s*:?\s*(\d(?:[.,]\d)?)(?:\s*-\s*(\d(?:[.,]\d)?))?/i, (m) => {
    const a = num(m[1])!;
    const b = num(m[2]);
    out.rir = b !== null ? (a + b) / 2 : a;
  });
  take(/(?:\brpe\s*:?\s*|@\s*)(\d{1,2}(?:[.,]\d)?)(?:\s*-\s*(\d{1,2}(?:[.,]\d)?))?/i, (m) => {
    const a = num(m[1])!;
    const b = num(m[2]);
    const v = b !== null ? (a + b) / 2 : a;
    if (v >= 1 && v <= 10) out.rpe = v;
  });
  // Satztypen
  take(/\b(?:drop-?s[äa]tze?|drop-?sets?|dropsatz)\b/i, () => {
    out.dropSets = 1;
  });
  take(/\b(?:bis zum (?:muskel)?versagen|to failure|amrap|failure)\b/i, () => {
    out.failure = true;
  });

  // Sätze x Wiederholungen bzw. Sekunden
  take(/\b(\d{1,2})\s*x\s*(\d{1,3})\s*(?:s\b|sek(?:unden)?\.?|sec(?:onds?)?)/i, (m) => {
    out.sets = Number(m[1]);
    out.durationSeconds = Number(m[2]);
  });
  if (out.sets === null)
    take(/\b(\d{1,2})\s*x\s*(\d{1,3}(?:\s*\/\s*\d{1,3}){1,9})\b/i, (m) => {
      const reps = m[2].split("/").map((r) => Number(r.trim()));
      out.sets = Number(m[1]);
      out.repMin = Math.min(...reps);
      out.repMax = Math.max(...reps);
    });
  if (out.sets === null)
    take(/\b(\d{1,2})\s*x\s*(\d{1,3})(?:\s*-\s*(\d{1,3}))?(?:\s*(?:wdh\.?|wiederholungen|reps?|wh)\b)?/i, (m) => {
      out.sets = Number(m[1]);
      out.repMin = Number(m[2]);
      out.repMax = m[3] ? Number(m[3]) : Number(m[2]);
    });
  if (out.sets === null)
    take(/\b(\d{1,2})\s*(?:arbeits)?(?:s[äa]tze|satz|sets?)\b/i, (m) => {
      out.sets = Number(m[1]);
    });
  if (out.repMin === null)
    take(/\b(?:à|a|of|je|mit|zu)?\s*(\d{1,3})(?:\s*-\s*(\d{1,3}))?\s*(?:wdh\.?|wiederholungen|wiederholung|reps?|wh\.?)(?=\s|$|[^a-zäöü])/i, (m) => {
      out.repMin = Number(m[1]);
      out.repMax = m[2] ? Number(m[2]) : Number(m[1]);
    });
  if (out.repMin === null && out.durationSeconds === null && out.sets !== null)
    take(/\b(\d{1,3})\s*(?:s\b|sek(?:unden)?\.?|sec(?:onds?)?)\s*(?:halten|hold)?/i, (m) => {
      out.durationSeconds = Number(m[1]);
    });

  if (out.repMin !== null && out.repMax !== null && out.repMin > out.repMax) [out.repMin, out.repMax] = [out.repMax, out.repMin];
  out.rest = line
    .replace(/\s*·\s*/g, " · ")
    .replace(/(^[\s·,;:\-–/]+)|([\s·,;:\-–/@]+$)/g, "")
    .replace(/\(\s*\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return out;
}

export function hasPrescription(p: ParsedPrescription): boolean {
  return p.sets !== null || p.repMin !== null || p.durationSeconds !== null;
}

/** Zeile besteht nur aus einer Pausenangabe („Pause: 2 Min. 30 Sek.“). */
export function isRestOnly(line: string): number | null {
  const c = canonicalLine(line);
  if (!/^(?:pause|rest|ruhe|satzpause)\b/i.test(c)) return null;
  const p = parsePrescription(c);
  return p.restSeconds !== null && p.rest === "" ? p.restSeconds : null;
}
