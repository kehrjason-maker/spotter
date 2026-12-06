/**
 * Fehlertolerante Suche (Deutsch/Englisch) für Übungen und später Lebensmittel.
 * Bewusst ohne externe Abhängigkeit, deterministisch und testbar.
 */

export function normalize(input: string): string {
  return input
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function tokens(input: string): string[] {
  return normalize(input).split(" ").filter(Boolean);
}

/** Damerau-Levenshtein (optimal string alignment) mit Abbruch bei max. */
export function editDistance(a: string, b: string, max = 3): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let rowMin = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      rowMin = Math.min(rowMin, d[i][j]);
    }
    if (rowMin > max) return max + 1;
  }
  return d[a.length][b.length];
}

function allowedTypos(len: number): number {
  if (len < 4) return 0;
  if (len < 8) return 1;
  return 2;
}

/**
 * Bewertet, wie gut ein Suchbegriff zu einem Text passt (0 = kein Treffer).
 * Jeder Suchbegriff-Token muss in irgendeiner Form vorkommen.
 */
export function matchScore(query: string, candidate: string): number {
  const q = normalize(query);
  const c = normalize(candidate);
  if (!q || !c) return 0;
  if (q === c) return 100;
  const compactQ = q.replace(/ /g, "");
  const compactC = c.replace(/ /g, "");
  if (compactQ === compactC) return 95;
  if (c.startsWith(q)) return 80 - Math.min(10, c.length - q.length) * 0.5;

  const qt = q.split(" ");
  const ct = c.split(" ");
  let total = 0;
  for (const t of qt) {
    let best = 0;
    for (const w of ct) {
      if (w === t) best = Math.max(best, 1);
      else if (w.startsWith(t)) best = Math.max(best, 0.85);
      else if (t.length >= 4 && w.includes(t)) best = Math.max(best, 0.7);
      else {
        const allowed = allowedTypos(t.length);
        if (allowed > 0) {
          const dist = editDistance(t, w.slice(0, Math.max(t.length, Math.min(w.length, t.length + 1))), allowed);
          const full = editDistance(t, w, allowed);
          const dd = Math.min(dist, full);
          if (dd <= allowed) best = Math.max(best, 0.6 - dd * 0.1);
        }
      }
    }
    // Zusammengesetzte Wörter: "bankdruecken" in "langhantel bankdruecken"
    if (best === 0 && t.length >= 5 && compactC.includes(t)) best = 0.65;
    if (best === 0) return 0;
    total += best;
  }
  return Math.round((total / qt.length) * 60 * 10) / 10;
}

export interface SearchDoc<T> {
  item: T;
  /** Haupttitel (stärkste Gewichtung) */
  primary: string[];
  /** Synonyme, Marken etc. */
  secondary: string[];
  /** Zusatzbonus, z. B. Nutzungshäufigkeit (0–10). */
  boost?: number;
}

export function search<T>(docs: SearchDoc<T>[], query: string, limit = 20): { item: T; score: number }[] {
  if (!normalize(query)) return [];
  const results: { item: T; score: number }[] = [];
  for (const d of docs) {
    let s = 0;
    for (const p of d.primary) s = Math.max(s, matchScore(query, p));
    for (const p of d.secondary) s = Math.max(s, matchScore(query, p) * 0.95);
    if (s > 0) results.push({ item: d.item, score: s + (d.boost ?? 0) });
  }
  return results.sort((a, b) => b.score - a.score).slice(0, limit);
}
