/**
 * Alpha Progression: öffentliche Freigabeseite eines Plans (https://alphaprogression.com/<code>).
 *
 * Die Seite ist ohne Konto abrufbar und serverseitig gerendert. Sie enthält Planname,
 * Tage, Übungen mit Equipment, Satzanzahl und Wiederholungen. Pausen, RIR/RPE, Notizen,
 * Gewichte und Aufwärmsätze teilt Alpha Progression laut eigener Anleitung nicht.
 *
 * Bewusst ohne HTML-Bibliothek: nur die bekannten, eng begrenzten Strukturen werden gelesen,
 * alle Inhalte werden als Text behandelt (Entities dekodiert, Tags entfernt).
 */
import { parsePrescription } from "./prescription";
import { cleanText, emptyExercise, IMPORT_LIMITS, type ImportedDay, type ImportedPlan } from "./types";

export const AP_UNAVAILABLE = ["Pausenzeiten", "RIR/RPE", "Übungsnotizen", "Trainingsgewichte", "Aufwärmsätze", "Supersätze", "Wochentage"];

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

function text(html: string): string {
  return cleanText(decodeEntities(html.replace(/<[^>]*>/g, " ")), 200);
}

export class SourceFormatError extends Error {}

export function parseAlphaProgressionHtml(html: string): ImportedPlan {
  const doc = html.slice(0, IMPORT_LIMITS.maxHtmlBytes);
  const start = doc.indexOf('class="shared-content"');
  if (start < 0) throw new SourceFormatError("Auf der Seite wurde kein geteilter Plan gefunden. Ist der Link vollständig und noch gültig?");
  const section = doc.slice(start);
  const titleMatch = section.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const name = titleMatch ? text(titleMatch[1]) : null;

  const days: ImportedDay[] = [];
  const cards = section.split(/<div class="card"[^>]*>/i).slice(1);
  for (const card of cards.slice(0, IMPORT_LIMITS.maxDays + 3)) {
    const h3 = card.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i);
    const day: ImportedDay = { name: h3 ? cleanText(text(h3[1]), 40) : null, weekday: null, exercises: [] };
    const items = card.split(/<li\b[^>]*>/i).slice(1);
    for (const li of items) {
      const title = li.match(/<div class="title"[^>]*>([\s\S]*?)<\/div>/i);
      const sub = li.match(/<div class="subtitle"[^>]*>([\s\S]*?)<\/div>/i);
      if (!title) continue;
      // „Bankdrücken · Multipresse“: Name und Equipment
      const [exName, ...equipment] = text(title[1]).split(/\s*·\s*/);
      const e = emptyExercise(cleanText(exName, IMPORT_LIMITS.maxNameChars));
      if (equipment.length) e.name = cleanText(`${exName} · ${equipment.join(" · ")}`, IMPORT_LIMITS.maxNameChars);
      if (sub) {
        const p = parsePrescription(text(sub[1]));
        e.sets = p.sets;
        e.repMin = p.repMin;
        e.repMax = p.repMax;
        e.durationSeconds = p.durationSeconds;
        e.rir = p.rir;
        e.rpe = p.rpe;
        e.restSeconds = p.restSeconds;
      }
      day.exercises.push(e);
    }
    if (day.exercises.length) days.push(day);
  }
  if (!days.length) throw new SourceFormatError("Der geteilte Plan enthält keine lesbaren Trainingstage.");
  return { source: "alpha_progression", name, days, notes: [], unavailable: AP_UNAVAILABLE };
}
