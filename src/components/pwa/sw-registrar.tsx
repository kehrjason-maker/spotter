"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

/** Registriert den Service Worker und bietet Updates kontrolliert an. */
export function ServiceWorkerRegistrar() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const pathname = usePathname();

  useEffect(() => {
    if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;
    let refreshing = false;
    // Beim allerersten Besuch übernimmt der SW die Seite per clients.claim().
    // Das ist kein Update – ein Reload würde hier nur Formulareingaben löschen.
    const hadController = Boolean(navigator.serviceWorker.controller);
    const onController = () => {
      if (refreshing || !hadController) return;
      refreshing = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onController);
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).then((reg) => {
      if (reg.waiting && navigator.serviceWorker.controller) setWaiting(reg.waiting);
      reg.addEventListener("updatefound", () => {
        const sw = reg.installing;
        sw?.addEventListener("statechange", () => {
          if (sw.state === "installed" && navigator.serviceWorker.controller) setWaiting(sw);
        });
      });
      const interval = setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
      return () => clearInterval(interval);
    });
    return () => navigator.serviceWorker.removeEventListener("controllerchange", onController);
  }, []);

  // Während eines Trainings nicht ablenken und keine Bedienelemente verdecken; Hinweis erscheint danach.
  if (!waiting || pathname?.startsWith("/workout")) return null;
  return (
    <div role="status" className="fixed inset-x-3 bottom-[calc(var(--nav-h)+env(safe-area-inset-bottom)+12px)] z-50 mx-auto flex max-w-md items-center gap-3 rounded-xl bg-surface-2 px-4 py-3 text-sm shadow-lg md:bottom-4">
      <span className="flex-1">Eine neue Version von Spotter ist verfügbar.</span>
      <button className="font-medium text-primary" onClick={() => waiting.postMessage("SKIP_WAITING")}>
        Aktualisieren
      </button>
    </div>
  );
}
