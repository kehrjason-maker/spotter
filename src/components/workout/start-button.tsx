"use client";

import { Play } from "lucide-react";
import { LocalTime } from "@/components/ui/local-time";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import type { WorkoutTemplate } from "@/lib/domain/workout/session";
import { dropLocal, resumeWorkout, startWorkout } from "@/lib/workout/store";
import { discardWorkout, loadWorkoutForResume } from "@/server/workout-actions";
import type { OpenSession } from "@/server/workout-queries";
import { useWorkoutStore } from "./use-workout";

/**
 * Startet ein Training aus einer Vorlage – auch offline, da die Vorlage bereits geladen ist.
 * Läuft schon ein Training, wird stattdessen „Fortsetzen" angeboten (nie zwei parallel).
 */
export function StartWorkoutButton({
  template,
  label = "Training starten",
  spontaneous,
  size = "md",
  variant = "primary",
  hideWhenOtherActive,
  plain,
  className,
}: {
  template: WorkoutTemplate;
  label?: string;
  spontaneous?: boolean;
  size?: "md" | "lg" | "sm";
  variant?: "primary" | "secondary" | "ghost";
  hideWhenOtherActive?: boolean;
  /** Ohne Play-Symbol (für nachgeordnete Textaktionen). */
  plain?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const { active } = useWorkoutStore();
  // Trainingsansicht vorab laden: Der Start wechselt dann ohne Serverabruf sofort in das Training.
  useEffect(() => router.prefetch("/workout"), [router]);
  if (active) {
    const same = Boolean(active.trainingDayId) && active.trainingDayId === template.trainingDayId;
    if (!same && hideWhenOtherActive) return null;
    return (
      <ButtonLink href="/workout" size={size} variant={variant} className={className}>
        {plain ? null : <Play className={size === "lg" ? "h-5 w-5" : "h-4 w-4"} fill={variant === "primary" ? "currentColor" : "none"} />}
        {same ? "Training fortsetzen" : `„${active.name}“ fortsetzen`}
      </ButtonLink>
    );
  }
  return (
    <Button
      size={size}
      variant={variant}
      className={className}
      onClick={() => {
        startWorkout(template, { spontaneous });
        router.push("/workout");
      }}
    >
      {plain ? null : <Play className={size === "lg" ? "h-5 w-5" : "h-4 w-4"} fill={variant === "primary" ? "currentColor" : "none"} />}
      {label}
    </Button>
  );
}

const SHORT_TIME: Intl.DateTimeFormatOptions = { weekday: "short", hour: "2-digit", minute: "2-digit" };
const LONG_TIME: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" };

/**
 * Hinweis auf ein laufendes Training (z. B. auf „Heute"). Liegt lokal keins vor, aber auf dem
 * Server ein begonnenes (anderes Gerät, gelöschter Browserspeicher), wird Fortsetzen angeboten.
 */
export function ActiveWorkoutBanner({ open = [], compact }: { open?: OpenSession[]; compact?: boolean }) {
  const { active, outbox } = useWorkoutStore();
  const remote = active ? undefined : open.find((o) => !outbox.some((w) => w.id === o.id));
  if (remote) return <ResumeRemote session={remote} compact={compact} />;
  if (!active) return null;
  return (
    <ButtonLink href="/workout" className="w-full justify-between" size="lg">
      <span className="flex min-w-0 items-center gap-2">
        <Play className="h-5 w-5 shrink-0" fill="currentColor" />
        <span className="truncate">Training fortsetzen: {active.name}</span>
      </span>
    </ButtonLink>
  );
}

/**
 * Nicht beendetes Training vom Server. `compact`: eine Zeile unter der Hauptaktion auf „Heute“,
 * damit es den Start der nächsten Einheit nicht verdrängt.
 */
export function ResumeRemote({ session, compact, hero }: { session: OpenSession; compact?: boolean; hero?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function resume() {
    setBusy(true);
    setError(null);
    try {
      const res = await loadWorkoutForResume(session.id);
      if (!res.ok) setError(res.message);
      else if (resumeWorkout(res.workout)) router.push("/workout");
      else setError("Auf diesem Gerät läuft bereits ein anderes Training.");
    } catch {
      setError("Keine Verbindung. Fortsetzen ist nur online möglich.");
    } finally {
      setBusy(false);
    }
  }
  async function discard() {
    setBusy(true);
    setError(null);
    try {
      const res = await discardWorkout(session.id);
      if (!res.ok) setError("Verwerfen fehlgeschlagen.");
      else {
        dropLocal(session.id);
        router.refresh();
      }
    } catch {
      setError("Keine Verbindung. Verwerfen ist nur online möglich.");
    } finally {
      setBusy(false);
    }
  }
  if (hero)
    return (
      <div aria-label="Nicht beendetes Training" role="group">
        <p className="text-[15px] text-muted">
          Begonnen <LocalTime iso={session.startedAt} options={LONG_TIME} />, zuletzt geändert <LocalTime iso={session.updatedAt} options={SHORT_TIME} />, z. B. auf einem anderen Gerät.
        </p>
        {error ? <p className="mt-2 text-[14px] text-danger">{error}</p> : null}
        <Button size="lg" className="mt-4 w-full" disabled={busy} onClick={resume}>
          <Play className="h-5 w-5" fill="currentColor" /> {busy ? "Wird geladen …" : "Training fortsetzen"}
        </Button>
        <div className="mt-1 flex justify-center gap-2">
          {confirmDiscard ? (
            <>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmDiscard(false)} className="text-muted">
                Abbrechen
              </Button>
              <Button size="sm" variant="danger" disabled={busy} onClick={discard}>
                Endgültig verwerfen
              </Button>
            </>
          ) : (
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmDiscard(true)} className="text-muted">
              Verwerfen …
            </Button>
          )}
        </div>
      </div>
    );
  if (compact)
    return (
      <section className="rounded-xl bg-surface px-3 py-2.5" aria-label="Nicht beendetes Training">
        <p className="truncate text-[14px] font-medium">„{session.name}“ ist noch nicht beendet</p>
        <div className="flex items-center gap-2">
          <p className="min-w-0 flex-1 truncate text-[12px] text-muted tabular">Zuletzt <LocalTime iso={session.updatedAt} options={SHORT_TIME} /></p>
          {confirmDiscard ? (
            <>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmDiscard(false)} className="px-2 text-muted">
                Abbrechen
              </Button>
              <Button size="sm" variant="danger" disabled={busy} onClick={discard}>
                Endgültig verwerfen
              </Button>
            </>
          ) : (
            <>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmDiscard(true)} className="px-2 text-muted">
                Verwerfen …
              </Button>
              <Button size="sm" variant="secondary" disabled={busy} onClick={resume}>
                Hier fortsetzen
              </Button>
            </>
          )}
        </div>
        {error ? <p className="mt-1 text-[13px] text-danger">{error}</p> : null}
      </section>
    );
  return (
    <section className="rounded-card bg-surface p-4" aria-label="Nicht beendetes Training">
      <p className="text-[15px] font-semibold">„{session.name}“ ist noch nicht beendet</p>
      <p className="text-[13px] text-muted">
        Begonnen <LocalTime iso={session.startedAt} options={LONG_TIME} />, zuletzt geändert <LocalTime iso={session.updatedAt} options={LONG_TIME} /> – z. B. auf einem anderen Gerät.
      </p>
      {error ? <p className="mt-1 text-[13px] text-danger">{error}</p> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" disabled={busy} onClick={resume}>
          <Play className="h-4 w-4" fill="currentColor" /> Hier fortsetzen
        </Button>
        {confirmDiscard ? (
          <Button size="sm" variant="danger" disabled={busy} onClick={discard}>
            Endgültig verwerfen
          </Button>
        ) : (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmDiscard(true)}>
            Verwerfen …
          </Button>
        )}
      </div>
    </section>
  );
}
