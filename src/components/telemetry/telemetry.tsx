"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/telemetry/client";
import { markAppOpen } from "@/server/telemetry-actions";

/** Unbehandelte JavaScript-Fehler melden (bereinigt, gedrosselt). In jedem Layout einmal eingebunden. */
export function ErrorListener() {
  useEffect(() => {
    const onError = (e: ErrorEvent) => {
      // Fehler aus Browser-Erweiterungen oder fremden Skripten ohne Details ignorieren.
      if (!e.message || e.message === "Script error.") return;
      reportClientError("js_error", e.error ?? e.message);
    };
    const onRejection = (e: PromiseRejectionEvent) => reportClientError("unhandled_rejection", e.reason);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}

const OPEN_KEY = "spotter-app-open";

/** Einmal pro Tag „App geöffnet“ speichern (Wiederkehr-Kennzahl, ohne Inhalte). */
export function ActiveDay() {
  useEffect(() => {
    const today = new Date().toISOString().slice(0, 10);
    try {
      if (localStorage.getItem(OPEN_KEY) === today) return;
      localStorage.setItem(OPEN_KEY, today);
    } catch {
      return;
    }
    void markAppOpen().catch(() => {});
  }, []);
  return null;
}
