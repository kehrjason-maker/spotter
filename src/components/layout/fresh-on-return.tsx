"use client";

import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";
import { FRESH_MAX_AGE_MS, standAge } from "@/lib/tab-cache";

/**
 * Hält die Haupt-Tabs aktuell, ohne sie auszublenden.
 *
 * Wie ein Tab sofort erscheint: Sein Inhalt ist mit `"use cache: private"` (Profil TAB_CACHE)
 * zwischengespeichert. Damit gehört er zur App Shell, die die Tab-Leiste vorlädt, und ein bereits
 * besuchter (oder vorgeladener) Tab kommt ohne Serveranfrage und ohne „Wird geladen“.
 *
 * Wie er aktuell bleibt:
 * - Änderungen (Satz, Essen, Plan, Gewicht) laufen über Server Actions mit `revalidatePath`. Das leert
 *   den Cache im Browser, die Tab-Leiste lädt alle Tabs mit dem neuen Stand nach.
 * - Wird ein Tab wieder sichtbar (Tabwechsel oder App kommt aus dem Hintergrund) und ist sein Stand
 *   älter als `maxAgeMs`, lädt diese Komponente ihn im Hintergrund neu: `router.refresh()` in einer
 *   Transition, der sichtbare Inhalt bleibt stehen, bis der neue da ist.
 */
const firstSeen = new Map<string, number>();

export function FreshOnReturn({ renderedAt, maxAgeMs = FRESH_MAX_AGE_MS }: { renderedAt: string; maxAgeMs?: number }) {
  const router = useRouter();
  const [, startTransition] = useTransition();

  useEffect(() => {
    // Läuft beim ersten Anzeigen eines Stands und jedes Mal, wenn <Activity> den Tab wieder einblendet.
    if (!firstSeen.has(renderedAt)) {
      firstSeen.set(renderedAt, Date.now());
      if (firstSeen.size > 50) firstSeen.delete(firstSeen.keys().next().value as string);
    }
    const refreshIfOld = () => {
      const now = Date.now();
      if (standAge(renderedAt, firstSeen.get(renderedAt) ?? now, now) >= maxAgeMs) startTransition(() => router.refresh());
    };
    refreshIfOld();
    const onVisible = () => {
      if (document.visibilityState === "visible") refreshIfOld();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [renderedAt, maxAgeMs, router]);

  return null;
}
