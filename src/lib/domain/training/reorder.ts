/**
 * Reihenfolge ändern ohne Duplikate oder verlorene Einträge (Drag-and-drop in Planeditor und Training).
 */

/** Verschiebt das Element an Position `from` nach `to` (Index in der Liste ohne das Element). */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  if (from < 0 || from >= list.length) return [...list];
  const target = Math.max(0, Math.min(list.length - 1, to));
  const out = [...list];
  const [item] = out.splice(from, 1);
  out.splice(target, 0, item);
  return out;
}

/** Prüft, ob `next` genau dieselben Einträge wie `prev` enthält (nur andere Reihenfolge). */
export function isPermutation<T>(prev: readonly T[], next: readonly T[]): boolean {
  if (prev.length !== next.length) return false;
  const count = new Map<T, number>();
  for (const x of prev) count.set(x, (count.get(x) ?? 0) + 1);
  for (const x of next) {
    const n = count.get(x);
    if (!n) return false;
    count.set(x, n - 1);
  }
  return true;
}
