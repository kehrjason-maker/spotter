import { ArrowLeft, ChevronRight, Download } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/layout/page";
import { Card } from "@/components/ui/card";
import { formatNumberDe } from "@/lib/dates";
import { cn } from "@/lib/cn";
import { requireUser } from "@/server/auth";
import { getRecentSessions } from "@/server/workout-queries";
import { getProfile } from "@/server/queries";
import { statusLabel, statusTone } from "@/components/workout/status-label";
import { activeMinutes } from "@/lib/domain/workout/session";

export const metadata = { title: "Trainingsverlauf" };


async function HistoryContent() {
  const { supabase, userId } = await requireUser();
  const [sessions, profile] = await Promise.all([getRecentSessions(supabase, userId, 50), getProfile(supabase, userId)]);
  // Zeit in der Zeitzone des Nutzers (der Server läuft in UTC).
  const dateFmt = new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: profile?.timezone ?? "Europe/Berlin" });
  return (
    <>
      {sessions.length === 0 ? (
        <Card>
          <p className="text-[15px]">Noch keine Trainings erfasst.</p>
          <p className="mt-1 text-sm text-muted">Starte ein Training über „Training“ oder „Heute“.</p>
        </Card>
      ) : (
        <ul className="divide-y divide-border rounded-card bg-surface">
          {sessions.map((s) => {
            const minutes = s.started_at && s.finished_at ? activeMinutes({ startedAt: s.started_at, finishedAt: s.finished_at, pausedSeconds: s.paused_seconds }) : null;
            return (
              <li key={s.id}>
                <Link href={`/training/history/${s.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-medium">{s.name}</p>
                    <p className="text-[13px] text-muted tabular">
                      {s.started_at ? dateFmt.format(new Date(s.started_at)) : "–"}
                      {minutes !== null ? ` · ${minutes} min` : ""}
                      {s.completion_ratio !== null && !s.is_spontaneous ? ` · ${formatNumberDe(s.completion_ratio * 100)} % des Plans` : ""}
                    </p>
                  </div>
                  <span className={cn("shrink-0 rounded-md px-2 py-0.5 text-xs font-medium", statusTone(s.status))}>{statusLabel(s)}</span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

export default function HistoryPage() {
  return (
    <div className="space-y-4 pt-4">
      <Link href="/training" className="inline-flex items-center gap-1 text-sm text-muted hover:text-text">
        <ArrowLeft className="h-4 w-4" /> Training
      </Link>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-[26px] font-semibold tracking-tight">Trainingsverlauf</h1>
        <a href="/api/export/workouts" download aria-label="Trainings als CSV exportieren" className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm text-muted hover:bg-surface-2 hover:text-text">
          <Download className="h-4 w-4" /> CSV
        </a>
      </div>
      <Suspense fallback={<PageSkeleton />}>
        <HistoryContent />
      </Suspense>
    </div>
  );
}
