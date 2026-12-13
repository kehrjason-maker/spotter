"use client";

import { RefreshCw, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

export function ServiceWorkerRegistrar() {
  const pathname = usePathname();
  const [release, setRelease] = useState("");
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [dismissed, setDismissed] = useState("");
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    let closed = false;
    let registration: ServiceWorkerRegistration | undefined;
    let installing: ServiceWorker | null = null;
    let pending = false;
    const inspect = () => {
      if (!closed && navigator.serviceWorker.controller) setWaiting(registration?.waiting ?? null);
    };
    const watch = () => {
      installing?.removeEventListener("statechange", inspect);
      installing = registration?.installing ?? null;
      installing?.addEventListener("statechange", inspect);
      inspect();
    };
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .then((reg) => {
          if (closed) return;
          registration = reg;
          reg.addEventListener("updatefound", watch);
          watch();
        })
        .catch(() => {});
    }

    async function check() {
      setOnline(navigator.onLine);
      if (document.hidden || !navigator.onLine || pending) return;
      pending = true;
      try {
        const response = await fetch("/api/version", { cache: "no-store", signal: AbortSignal.timeout(10000) });
        if (!response.ok || response.redirected) return;
        const data = await response.json();
        if (closed || typeof data?.release !== "string") return;
        setRelease(data.release === process.env.NEXT_PUBLIC_RELEASE_ID ? "" : data.release);
        if (data.release !== process.env.NEXT_PUBLIC_RELEASE_ID) void registration?.update().catch(() => {});
      } catch {
        // Bei Netzproblemen bleibt die geöffnete App nutzbar.
      } finally {
        pending = false;
      }
    }
    void check();
    const timer = window.setInterval(check, 300000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("pageshow", check);
    window.addEventListener("online", check);
    window.addEventListener("offline", check);
    return () => {
      closed = true;
      clearInterval(timer);
      registration?.removeEventListener("updatefound", watch);
      installing?.removeEventListener("statechange", inspect);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("pageshow", check);
      window.removeEventListener("online", check);
      window.removeEventListener("offline", check);
    };
  }, []);

  const key = release || (waiting ? "worker" : "");
  if (!key || key === dismissed || !online || pathname?.startsWith("/workout")) return null;

  async function reload() {
    if (busy || !navigator.onLine) return;
    setBusy(true);
    if (waiting?.state === "installed") {
      await new Promise<void>((resolve) => {
        const done = () => {
          clearTimeout(timer);
          navigator.serviceWorker.removeEventListener("controllerchange", done);
          resolve();
        };
        const timer = window.setTimeout(done, 3000);
        navigator.serviceWorker.addEventListener("controllerchange", done);
        try {
          waiting.postMessage("SKIP_WAITING");
        } catch {
          done();
        }
      });
    }
    if (navigator.onLine && !location.pathname.startsWith("/workout")) location.reload();
    else setBusy(false);
  }

  return (
    <aside
      aria-label="App-Update"
      className="fixed inset-x-3 bottom-[calc(var(--nav-h)+env(safe-area-inset-bottom)+12px)] z-40 mx-auto flex max-w-md items-center gap-2 rounded-2xl border border-border bg-surface py-2 pl-4 pr-1 text-sm shadow-xl md:bottom-4"
    >
      <span role="status" className="flex-1 font-semibold">
        Neues Update verfügbar
      </span>
      <button
        type="button"
        disabled={busy}
        onClick={reload}
        className="flex min-h-11 items-center gap-1.5 rounded-xl bg-primary px-3 font-semibold text-on-primary"
      >
        <RefreshCw size={15} aria-hidden className={busy ? "motion-safe:animate-spin" : ""} />
        {busy ? "Lädt …" : "Neu laden"}
      </button>
      <button
        type="button"
        disabled={busy}
        aria-label="Update später laden"
        onClick={() => setDismissed(key)}
        className="grid size-11 place-items-center text-muted"
      >
        <X size={18} aria-hidden />
      </button>
    </aside>
  );
}
