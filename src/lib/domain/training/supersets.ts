/**
 * Supersätze: gleiche Gruppen-ID bei direkt aufeinanderfolgenden Übungen.
 * Gemeinsame Regeln für Trainingsmodus und Plan-Builder.
 */
export interface Groupable {
  supersetGroup?: string | null;
}

type IdFn = () => string;

/**
 * Einzelne Übungen verlieren die Gruppe; eine wieder auftauchende Gruppe
 * (nach Umsortieren) bekommt eine neue Kennung.
 */
export function normalizeGroups<T extends Groupable>(list: T[], id: IdFn): (T & { supersetGroup: string | null })[] {
  const out = list.map((e) => ({ ...e, supersetGroup: e.supersetGroup ?? null }));
  const seen = new Set<string>();
  let i = 0;
  while (i < out.length) {
    const g = out[i].supersetGroup;
    if (!g) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < out.length && out[j + 1].supersetGroup === g) j++;
    if (j === i) out[i].supersetGroup = null;
    else if (seen.has(g)) {
      const fresh = id();
      for (let k = i; k <= j; k++) out[k].supersetGroup = fresh;
    }
    seen.add(g);
    i = j + 1;
  }
  return out;
}

/** Mit der nächsten Übung verbinden (bzw. deren Supersatz beitreten) oder aus dem Supersatz lösen. */
export function toggleGroup<T extends Groupable>(list: T[], index: number, id: IdFn): (T & { supersetGroup: string | null })[] {
  const out = list.map((e) => ({ ...e, supersetGroup: e.supersetGroup ?? null }));
  const cur = out[index];
  if (!cur) return out;
  if (cur.supersetGroup) {
    const g = cur.supersetGroup;
    cur.supersetGroup = null;
    // Übungen danach bilden ggf. eine eigene Gruppe.
    const fresh = id();
    for (let k = index + 1; k < out.length && out[k].supersetGroup === g; k++) out[k].supersetGroup = fresh;
  } else {
    const next = out[index + 1];
    if (!next) return out;
    const g = next.supersetGroup ?? id();
    cur.supersetGroup = g;
    next.supersetGroup = g;
  }
  return normalizeGroups(out, id);
}

/** Anzeige „A1“, „A2“, „B1“ … je Position; null = kein Supersatz. */
export function groupLabels(list: Groupable[]): (string | null)[] {
  const letters = new Map<string, string>();
  const counts = new Map<string, number>();
  return list.map((e) => {
    const g = e.supersetGroup;
    if (!g) return null;
    if (!letters.has(g)) letters.set(g, String.fromCharCode(65 + (letters.size % 26)));
    const n = (counts.get(g) ?? 0) + 1;
    counts.set(g, n);
    return `${letters.get(g)}${n}`;
  });
}
