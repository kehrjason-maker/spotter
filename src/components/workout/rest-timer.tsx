"use client";

import { Pause, Play, RotateCcw, SkipForward } from "lucide-react";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/cn";
import { dispatch } from "@/lib/workout/store";
import { useWorkoutPrefs } from "@/lib/workout/prefs";
import { beep } from "@/lib/workout/signal";
import { formatClock } from "./use-workout";

/**
 * Pausentimer als kompakte Leiste unten. Die Restzeit wird immer aus dem gespeicherten Endzeitpunkt
 * berechnet (nicht aus gezählten Intervallen): Sperrbildschirm, App-Wechsel oder Neuladen verfälschen
 * die Zeit nicht. Beim Zurückkehren in die App kommt das Signal, falls die Pause inzwischen vorbei ist.
 */
export function RestTimer({
  restEndsAt,
  pausedSeconds,
  totalSeconds,
  now,
}: {
  restEndsAt: string | null;
  pausedSeconds: number | null;
  totalSeconds: number | null;
  now: number;
}) {
  const { restSound, restVibrate } = useWorkoutPrefs();
  const paused = pausedSeconds !== null;
  const remaining = paused ? pausedSeconds : restEndsAt ? (Date.parse(restEndsAt) - now) / 1000 : null;
  const signalled = useRef<string | null>(null);
  useEffect(() => {
    if (paused || !restEndsAt || remaining === null) return;
    // Signal nur einmal je Pause und nur kurz nach dem Ende (nicht, wenn man nach 10 Minuten zurückkehrt).
    if (remaining <= 0 && remaining > -30 && signalled.current !== restEndsAt) {
      signalled.current = restEndsAt;
      if (restVibrate && "vibrate" in navigator) navigator.vibrate?.([200, 100, 200]);
      if (restSound) beep();
    }
    // Nach einer Minute Überziehung schließt sich die Anzeige von selbst.
    if (remaining <= -60) dispatch({ type: "stopRest" });
  }, [remaining, restEndsAt, paused, restSound, restVibrate]);
  if (remaining === null) return null;
  const over = remaining <= 0;
  const total = Math.max(totalSeconds ?? 0, remaining, 1);
  const pct = over ? 100 : Math.min(100, Math.max(0, 100 - (remaining / total) * 100));
  const small = "grid h-11 min-w-11 shrink-0 place-items-center rounded-xl bg-surface-2 px-2 text-[14px] font-semibold tabular hover:bg-border";
  return (
    <div className="relative border-t border-border bg-surface/95 px-3 py-2 backdrop-blur" role="timer" aria-live="off" aria-label="Satzpause">
      <div className="absolute inset-x-0 top-0 h-[3px] bg-surface-2" aria-hidden>
        <div className={cn("h-full transition-[width] duration-1000 ease-linear", over ? "bg-primary" : "bg-primary/70")} style={{ width: `${pct}%` }} />
      </div>
      <div className="mx-auto flex max-w-2xl items-center gap-1.5">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{paused ? "Pause angehalten" : over ? "Pause vorbei" : "Pause"}</p>
          <p data-testid="rest-time" className={cn("text-[28px] font-bold leading-none tracking-tight tabular", over && "text-primary", paused && "text-muted")}>
            {over ? `+${formatClock(-remaining)}` : formatClock(Math.max(0, remaining))}
          </p>
        </div>
        {over ? null : (
          <>
            <button type="button" className={small} onClick={() => dispatch({ type: "adjustRest", seconds: -15 })} aria-label="Pause 15 Sekunden kürzer">
              −15
            </button>
            <button type="button" className={small} onClick={() => dispatch({ type: "adjustRest", seconds: 15 })} aria-label="Pause 15 Sekunden länger">
              +15
            </button>
            <button type="button" className={small} onClick={() => dispatch({ type: paused ? "resumeRest" : "pauseRest" })} aria-label={paused ? "Pause fortsetzen" : "Pause anhalten"}>
              {paused ? <Play className="h-5 w-5" /> : <Pause className="h-5 w-5" />}
            </button>
            {totalSeconds ? (
              <button type="button" className={small} onClick={() => dispatch({ type: "resetRest" })} aria-label="Pause neu starten">
                <RotateCcw className="h-4 w-4" />
              </button>
            ) : null}
          </>
        )}
        <button
          type="button"
          onClick={() => dispatch({ type: "stopRest" })}
          className={cn(
            "inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl px-3 text-[14px] font-semibold",
            over ? "bg-primary px-5 text-on-primary" : "bg-surface-2 hover:bg-border",
          )}
        >
          {over ? (
            "Weiter"
          ) : (
            <>
              <SkipForward className="h-4 w-4 min-[400px]:hidden" aria-hidden />
              <span className="max-[399px]:sr-only">Überspringen</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
