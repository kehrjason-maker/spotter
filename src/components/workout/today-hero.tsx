"use client";

import { ChevronRight, Play } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { workoutTotals, type WorkoutTemplate } from "@/lib/domain/workout/session";
import type { OpenSession } from "@/server/workout-queries";
import { ResumeRemote, StartWorkoutButton } from "./start-button";
import { useWorkoutStore } from "./use-workout";

/**
 * Oberer Bereich von „Heute“: genau eine Hauptaktion.
 * - Läuft lokal ein Training: „Training fortsetzen“ (sonst nichts, was davon ablenkt).
 * - Sonst: nächste geplante/flexible Einheit direkt starten („PULL starten“).
 * - Ein nicht beendetes Training (anderes Gerät, gelöschter Speicher) steht kompakt darunter.
 * - „Freies Training“ ist nachgeordnet.
 */
export function TodayHero({
  eyebrow,
  title,
  meta,
  href,
  status,
  note,
  template,
  startLabel,
  cta,
  secondary,
  links,
  free,
  open,
  week,
}: {
  eyebrow: string;
  title: string;
  meta?: string | null;
  /** Detailseite der Einheit (Plan oder Verlauf). */
  href?: string | null;
  /** Statusabzeichen, z. B. für ein heute erledigtes Training. */
  status?: ReactNode;
  note?: string | null;
  template?: WorkoutTemplate | null;
  startLabel?: string;
  /** Hauptaktion ohne Vorlage (z. B. „Trainingsplan erstellen“). */
  cta?: { href: string; label: string };
  secondary?: { href: string; label: string };
  /** Weitere, nachgeordnete Wege (Textlinks). */
  links?: { href: string; label: string }[];
  free: WorkoutTemplate;
  open: OpenSession[];
  week: WeekBarData | null;
}) {
  const { active, outbox } = useWorkoutStore();
  const remote = active ? undefined : open.find((o) => !outbox.some((w) => w.id === o.id));

  if (active) {
    const sets = workoutTotals(active).workingSets;
    const since = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit" }).format(new Date(active.startedAt));
    return (
      <section aria-labelledby="today-next" className="pb-2">
        <Eyebrow text="Läuft gerade" live />
        <h2 id="today-next" className="mt-1 truncate text-[28px] font-semibold leading-tight tracking-tight">
          {active.name}
        </h2>
        <p className="mt-1 text-[15px] text-muted tabular">
          Seit {since} Uhr · {sets} {sets === 1 ? "Satz" : "Sätze"} erledigt
        </p>
        <WeekBar week={week} />
        <ButtonLink href="/workout" size="lg" className="mt-5">
          <Play className="h-5 w-5" fill="currentColor" /> Training fortsetzen
        </ButtonLink>
      </section>
    );
  }

  const heading = (
    <>
      <h2 id="today-next" className="mt-1 text-[28px] font-semibold leading-tight tracking-tight">
        {title}
      </h2>
      {meta ? <p className="mt-1 line-clamp-2 text-[15px] text-muted">{meta}</p> : null}
    </>
  );
  return (
    <section aria-labelledby="today-next" className="pb-2">
      <Eyebrow text={eyebrow} />
      {href ? (
        <Link href={href} className="group -mx-2 flex items-center gap-2 rounded-xl px-2 py-0.5 hover:bg-surface">
          <div className="min-w-0 flex-1">{heading}</div>
          <ChevronRight className="h-5 w-5 shrink-0 text-muted group-hover:text-text" aria-hidden />
        </Link>
      ) : (
        heading
      )}
      {status ? <div className="mt-2">{status}</div> : null}
      {note ? <p className="mt-2 text-[15px] text-muted">{note}</p> : null}
      <WeekBar week={week} />
      {template ? (
        <div className="mt-5">
          <StartWorkoutButton template={template} label={startLabel} size="lg" hideWhenOtherActive />
        </div>
      ) : null}
      {cta ? (
        <ButtonLink href={cta.href} size="lg" className="mt-5">
          {cta.label}
        </ButtonLink>
      ) : null}
      {secondary ? (
        <ButtonLink href={secondary.href} variant="secondary" className="mt-2">
          {secondary.label}
        </ButtonLink>
      ) : null}
      {links?.length ? (
        <div className="mt-1 flex justify-center gap-4">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="inline-flex h-10 items-center text-sm font-medium text-muted hover:text-text">
              {l.label}
            </Link>
          ))}
        </div>
      ) : null}
      {remote ? (
        <div className="mt-3">
          <ResumeRemote session={remote} compact />
        </div>
      ) : null}
      <div className={cn("flex", template || cta ? "mt-2 justify-center" : "mt-4")}>
        <StartWorkoutButton
          template={free}
          label="Freies Training starten"
          spontaneous
          variant={template || cta ? "ghost" : "secondary"}
          size={template || cta ? "sm" : "md"}
          hideWhenOtherActive
          plain={Boolean(template || cta)}
        />
      </div>
    </section>
  );
}

function Eyebrow({ text, live }: { text: string; live?: boolean }) {
  return (
    <p className={cn("flex items-center gap-1.5 text-[13px] font-semibold uppercase tracking-wide", live ? "text-primary" : "text-muted")}>
      {live ? <span className="h-2 w-2 rounded-full bg-primary motion-safe:animate-pulse" aria-hidden /> : null}
      {text}
    </p>
  );
}

export interface WeekBarData {
  planned: number;
  completed: number;
  partial: number;
  /** Diese Woche bewusst übersprungene Einheiten (optional). */
  skipped?: number;
}

/** Wochenfortschritt als Segmente: grün = vollständig, hellgrün = teilweise absolviert. */
function WeekBar({ week }: { week: WeekBarData | null }) {
  if (!week || week.planned <= 0) return null;
  return (
    <div className="mt-3 flex items-center gap-3">
      <div className="flex flex-1 gap-1" aria-hidden>
        {Array.from({ length: Math.min(week.planned, 7) }, (_, i) => (
          <span
            key={i}
            className={cn("h-1.5 flex-1 rounded-full", i < week.completed ? "bg-primary" : i < week.completed + week.partial ? "bg-primary/40" : "bg-surface-2")}
          />
        ))}
      </div>
      <span className="shrink-0 text-[13px] text-muted tabular">
        {week.completed} von {week.planned} {week.planned === 1 ? "Einheit" : "Einheiten"} vollständig
        {week.partial ? ` · ${week.partial} teilweise` : ""}
        {week.skipped ? ` · ${week.skipped} übersprungen` : ""}
      </span>
    </div>
  );
}
