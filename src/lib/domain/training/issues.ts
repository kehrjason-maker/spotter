/**
 * Plan-Hinweise für die Anzeige bündeln: Statt „Bizeps wird nicht trainiert“, „Waden wird nicht trainiert“ …
 * einzeln untereinander erscheint ein Hinweis „Nicht trainiert: Bizeps, Waden und Seitliche Schulter.“
 * Fehler und alle anderen Hinweise bleiben unverändert und in ihrer Reihenfolge.
 */
interface IssueLike {
  severity: string;
  code: string;
  message: string;
}

const UNTRAINED = /^(.+?) wird in diesem Plan nicht trainiert\.?$/;

function joinDe(items: string[]): string {
  return items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} und ${items.at(-1)}`;
}

export function bundleIssues<T extends IssueLike>(issues: readonly T[]): T[] {
  const untrained = issues.filter((i) => i.code === "muscle_untrained");
  if (untrained.length < 2) return [...issues];
  const muscles = untrained.map((i) => i.message.match(UNTRAINED)?.[1] ?? null);
  // Unerwarteter Wortlaut: lieber einzeln lassen als Text verlieren.
  if (muscles.some((m) => m === null)) return [...issues];
  const bundled: T = { ...untrained[0], message: `Nicht trainiert: ${joinDe(muscles as string[])}.` };
  const out: T[] = [];
  for (const i of issues) {
    if (i.code !== "muscle_untrained") out.push(i);
    else if (i === untrained[0]) out.push(bundled);
  }
  return out;
}
