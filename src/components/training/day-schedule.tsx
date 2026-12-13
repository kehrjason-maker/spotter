"use client";

import { CalendarClock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { WEEKDAY_LONG_DE, WEEKDAY_SHORT_DE, formatDateDe } from "@/lib/dates";
import type { SlotState } from "@/lib/domain/training/week";
import { changeTrainingDay } from "@/server/schedule-actions";

/** Tag dieser Woche überspringen, verschieben oder Änderung zurücknehmen. Der Plan selbst bleibt unverändert. */
export function DaySchedule({
  dayId,
  dayName,
  state,
  plannedWeekday,
  targets,
}: {
  dayId: string;
  dayName: string;
  state: SlotState;
  plannedWeekday: number | null;
  /** Mögliche Zieldaten (ISO) mit Wochentag 0–6 */
  targets: { date: string; weekday: number }[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function run(action: "skip" | "move" | "reset", movedTo?: string) {
    setError(null);
    start(async () => {
      const res = await changeTrainingDay({ trainingDayId: dayId, action, movedTo: movedTo ?? null }).catch(() => ({ ok: false as const, message: "Keine Verbindung. Bitte später erneut versuchen." }));
      if (!res.ok) return setError(res.message);
      setOpen(false);
      router.refresh();
    });
  }

  if (plannedWeekday === null) return (
    <div>
      <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(state === "skipped" ? "reset" : "skip")}>
        {state === "skipped" ? "Überspringen rückgängig machen" : "Diese Woche überspringen"}
      </Button>
      {error ? <Notice tone="danger">{error}</Notice> : null}
    </div>
  );

  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        <CalendarClock className="h-4 w-4" /> {state === "planned" ? "Verschieben oder überspringen" : "Anpassung ändern"}
      </Button>
      <Sheet open={open} onClose={() => !pending && setOpen(false)} title={`${dayName} – diese Woche`}>
        <div className="space-y-3">
          <p className="text-sm text-muted">
            Gilt nur für diese Woche. Dein Plan bleibt unverändert, ab nächster Woche ist {dayName} wieder am {WEEKDAY_LONG_DE[plannedWeekday]} geplant.
          </p>
          {error ? <Notice tone="danger">{error}</Notice> : null}
          {targets.length ? (
            <div>
              <p className="mb-2 text-sm font-medium">Verschieben auf</p>
              <div className="grid grid-cols-2 gap-2">
                {targets.map((t) => (
                  <Button key={t.date} variant="secondary" disabled={pending} onClick={() => run("move", t.date)}>
                    {WEEKDAY_SHORT_DE[t.weekday]}, {formatDateDe(t.date)}
                  </Button>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted">In dieser Woche ist kein weiterer Tag zum Verschieben frei.</p>
          )}
          {state !== "skipped" ? (
            <Button variant="secondary" className="w-full" disabled={pending} onClick={() => run("skip")}>
              Diese Woche überspringen
            </Button>
          ) : null}
          {state !== "planned" ? (
            <Button variant="ghost" className="w-full" disabled={pending} onClick={() => run("reset")}>
              Wie geplant ({WEEKDAY_LONG_DE[plannedWeekday]})
            </Button>
          ) : null}
        </div>
      </Sheet>
    </>
  );
}
