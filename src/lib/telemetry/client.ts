"use client";

import { APP_VERSION_LABEL } from "@/lib/app-version";
import { scrubMessage, normalizeArea, type TelemetryKind } from "./sanitize";

/**
 * Technische Fehler an Spotter melden (docs/MONITORING.md). Wirft nie, blockiert nie die Oberfläche.
 * Gleiche Fehler werden je Sitzung gedrosselt; ohne Netz wird nichts gesendet.
 */
const DEVICE_KEY = "spotter-device-id";
const sent = new Map<string, number>();
const THROTTLE_MS = 5 * 60_000;
let sessionCount = 0;
const SESSION_MAX = 30;

function deviceId(): string | null {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return null;
  }
}

export function reportClientError(kind: TelemetryKind, error: unknown, extra?: { digest?: string; area?: string }) {
  try {
    if (typeof window === "undefined" || navigator.onLine === false) return;
    const message = scrubMessage(error);
    const key = `${kind}:${message.slice(0, 80)}`;
    const now = Date.now();
    if ((sent.get(key) ?? 0) > now - THROTTLE_MS || sessionCount >= SESSION_MAX) return;
    sent.set(key, now);
    sessionCount++;
    const body = JSON.stringify({
      kind,
      message,
      area: normalizeArea(extra?.area ?? location.pathname),
      digest: extra?.digest?.slice(0, 60) ?? null,
      appVersion: APP_VERSION_LABEL,
      deviceId: deviceId(),
    });
    const blob = new Blob([body], { type: "application/json" });
    if (!navigator.sendBeacon?.("/api/telemetry", blob)) {
      void fetch("/api/telemetry", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true }).catch(() => {});
    }
  } catch {
    /* Monitoring darf nie selbst Fehler verursachen */
  }
}
