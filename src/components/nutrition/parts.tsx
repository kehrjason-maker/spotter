"use client";

/** Gemeinsame Bausteine des Ernährungsbereichs (Ernährung 2.0). */
import { Apple, ChevronLeft, Coffee, Salad, Soup, UtensilsCrossed, X, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { formatNumberDe } from "@/lib/dates";
import { progressRatio } from "@/lib/domain/nutrition/budget";
import type { MealSlot } from "@/lib/domain/nutrition/diary";

export const MEAL_ICONS: Record<MealSlot, LucideIcon> = {
  breakfast: Coffee,
  lunch: Salad,
  dinner: Soup,
  snack: Apple,
  custom: UtensilsCrossed,
};

/** Zurück: in der App-Historie, sonst zur angegebenen Seite (z. B. direkt geöffneter Link). */
export function useBack(fallback: string) {
  const router = useRouter();
  return () => {
    if (typeof window !== "undefined" && window.history.length > 1) router.back();
    else router.replace(fallback);
  };
}

/** Kopfzeile der Unterseiten (Mahlzeit, Erfassen, Tagesanalyse): Zurück, Titel, rechte Aktion. */
export function FocusHeader({ title, subtitle, onBack, close, right }: { title: string; subtitle?: ReactNode; onBack: () => void; close?: boolean; right?: ReactNode }) {
  return (
    <header className="pt-safe sticky top-0 z-20 -mx-4 border-b border-border bg-bg/95 px-2 backdrop-blur md:mx-0">
      <div className="flex min-h-14 items-center gap-1">
        <button type="button" onClick={onBack} aria-label={close ? "Schließen" : "Zurück"} className="grid size-11 shrink-0 place-items-center rounded-full text-text hover:bg-surface-2">
          {close ? <X className="size-5" /> : <ChevronLeft className="size-6" />}
        </button>
        <div className="min-w-0 flex-1 px-1">
          <h1 className="truncate text-[17px] font-semibold">{title}</h1>
          {subtitle ? <p className="truncate text-[12px] text-muted">{subtitle}</p> : null}
        </div>
        {right ? <div className="flex shrink-0 items-center gap-1 pr-1">{right}</div> : null}
      </div>
    </header>
  );
}

/** Fester Bereich unten (Daumenreichweite), über Safe Area. */
export function BottomBar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("fixed inset-x-0 bottom-0 z-30 border-t border-border bg-bg/95 px-4 pb-[calc(env(safe-area-inset-bottom)+12px)] pt-3 backdrop-blur", className)}>
      <div className="mx-auto max-w-2xl">{children}</div>
    </div>
  );
}

/** Balken mit Null-Ziel-Schutz: ohne Ziel kein Balken (statt eines fälschlich vollen). */
export function Bar({ value, target, label, className }: { value: number; target: number | null | undefined; label: string; className?: string }) {
  const r = progressRatio(value, target);
  if (r === null) return <div className={cn("h-1.5 w-full rounded-full bg-surface-2", className)} aria-hidden />;
  const over = target !== null && target !== undefined && value > target * 1.05;
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={Math.round(target!)} aria-valuenow={Math.round(value)} className={cn("h-1.5 w-full overflow-hidden rounded-full bg-surface-2", className)}>
      <div className={cn("h-full rounded-full transition-[width] duration-300 ease-out", over ? "bg-warning" : "bg-primary")} style={{ width: `${r * 100}%` }} />
    </div>
  );
}

/** Makro mit Wert, Ziel und Balken. */
export function MacroStat({ label, value, target, missing, unit = "g" }: { label: string; value: number; target: number | null | undefined; missing?: number; unit?: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[12px] text-muted">{label}</p>
      <p className="truncate text-[15px] font-semibold tabular">
        {formatNumberDe(value, value > 0 && value < 100 ? 1 : 0)}
        <span className="text-[13px] font-normal text-muted">{target ? ` / ${formatNumberDe(target)} ${unit}` : ` ${unit}`}</span>
      </p>
      <Bar value={value} target={target} label={label} className="mt-1.5" />
      {missing ? <p className="mt-1 text-[11px] text-warning">{missing} ohne Angabe</p> : null}
    </div>
  );
}

/** Kalorienring. `ratio` null: nur der Hintergrundring. */
export function Ring({ ratio, over, size = 132, children }: { ratio: number | null; over?: boolean; size?: number; children?: ReactNode }) {
  const stroke = 10;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-surface-2)" strokeWidth={stroke} />
        {ratio !== null ? (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={over ? "var(--color-warning)" : "var(--color-primary)"}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - ratio)}
            className="transition-[stroke-dashoffset] duration-500 ease-out"
          />
        ) : null}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}

/** Kleine runde Plus-/Haken-Schaltfläche (44 px Tippfläche). */
export function AddToggle({ selected, onClick, label }: { selected: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      aria-label={selected ? `${label} aus Auswahl entfernen` : `${label} auswählen`}
      className="grid size-11 shrink-0 place-items-center rounded-full motion-safe:active:scale-90 motion-safe:transition-transform"
    >
      <span className={cn("grid size-8 place-items-center rounded-full transition-colors duration-150", selected ? "bg-primary text-on-primary" : "bg-surface-2 text-primary")}>
        {selected ? (
          <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
            <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="animate-check" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
            <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
          </svg>
        )}
      </span>
    </button>
  );
}

/** Zahl für Nährwerte: null → „unbekannt“ (nie 0). */
export function nv(v: number | null | undefined, digits = 1, unit = "g"): string {
  if (v === null || v === undefined) return "unbekannt";
  return `${formatNumberDe(v, digits)}${unit ? ` ${unit}` : ""}`;
}
