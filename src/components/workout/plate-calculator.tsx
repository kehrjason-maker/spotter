"use client";

import { Minus, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { ChipGroup, Segmented } from "@/components/ui/choice";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import { formatDecimalDe } from "@/lib/dates";
import { BAR_WEIGHTS_KG, PLATE_SIZES_KG, plateBreakdown } from "@/lib/domain/workout/plates";
import { dispatch } from "@/lib/workout/store";
import { setWorkoutPrefs, useWorkoutPrefs } from "@/lib/workout/prefs";

const kg = (v: number) => `${formatDecimalDe(v)} kg`;
const STEP = 2.5;

/** Satz, in den „Übernehmen“ das Gewicht schreibt (der aktuelle bzw. nächste offene Satz). */
export interface PlateTarget {
  exerciseId: string;
  setId: string;
  label: string;
  weightKg: number | null;
}

/**
 * Scheibenrechner für Langhantel- und SZ-Übungen: zeigt, welche Scheiben pro Seite auf die Stange gehören.
 * Stangengewicht und vorhandene Scheiben bleiben auf diesem Gerät gespeichert.
 */
export function PlateSheet({
  open,
  onClose,
  exerciseName,
  barType,
  target,
}: {
  open: boolean;
  onClose: () => void;
  exerciseName: string;
  barType: "barbell" | "ez_bar";
  target: PlateTarget | null;
}) {
  return (
    <Sheet open={open} onClose={onClose} title="Scheibenrechner">
      <PlateBody exerciseName={exerciseName} barType={barType} target={target} onDone={onClose} />
    </Sheet>
  );
}

function PlateBody({ exerciseName, barType, target, onDone }: { exerciseName: string; barType: "barbell" | "ez_bar"; target: PlateTarget | null; onDone: () => void }) {
  const prefs = useWorkoutPrefs();
  const barKg = barType === "ez_bar" ? prefs.ezBarKg : prefs.barKg;
  const [weight, setWeight] = useState<number>(() => target?.weightKg ?? barKg);
  const [text, setText] = useState(() => formatDecimalDe(target?.weightKg ?? barKg));
  const r = useMemo(() => plateBreakdown(weight, barKg, prefs.plates), [weight, barKg, prefs.plates]);
  const sideKg = r.perSide.reduce((a, b) => a + b, 0);

  const change = (v: number) => {
    const next = Math.max(0, Math.round(v * 100) / 100);
    setWeight(next);
    setText(formatDecimalDe(next));
  };
  const canApply = target !== null && (r.status === "exact" || r.status === "bar_only") && target.weightKg !== weight;

  return (
    <div className="space-y-4">
      <p className="-mt-1 text-[13px] text-muted">{exerciseName}</p>

      <div className="flex items-center gap-2">
        <button type="button" onClick={() => change(weight - STEP)} aria-label={`${formatDecimalDe(STEP)} kg weniger`} className="grid size-12 place-items-center rounded-xl bg-surface-2 hover:bg-border">
          <Minus className="h-5 w-5" />
        </button>
        <label className="relative flex-1">
          <span className="sr-only">Zielgewicht in kg</span>
          <input
            inputMode="decimal"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              const v = Number.parseFloat(e.target.value.replace(",", "."));
              if (Number.isFinite(v) && v >= 0 && v <= 1000) setWeight(v);
            }}
            onBlur={() => setText(formatDecimalDe(weight))}
            className="h-12 w-full rounded-xl border border-border bg-bg pr-10 text-center text-[24px] font-bold tabular outline-none focus:border-primary"
          />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[14px] text-muted">kg</span>
        </label>
        <button type="button" onClick={() => change(weight + STEP)} aria-label={`${formatDecimalDe(STEP)} kg mehr`} className="grid size-12 place-items-center rounded-xl bg-surface-2 hover:bg-border">
          <Plus className="h-5 w-5" />
        </button>
      </div>

      <BarDiagram perSide={r.perSide} />

      <div aria-live="polite" className="space-y-2">
        {r.status === "exact" || r.status === "approx" ? (
          <>
            <p className="text-[13px] font-medium text-muted">Pro Seite</p>
            {r.perSide.length ? (
              <ul aria-label="Scheiben pro Seite" className="flex flex-wrap gap-1.5">
                {r.perSide.map((p, i) => (
                  <li key={i} className="rounded-lg bg-surface-2 px-2.5 py-1 text-[15px] font-semibold tabular">
                    {formatDecimalDe(p)}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[15px]">Keine Scheiben</p>
            )}
            <p className="text-[13px] text-muted tabular">
              {kg(barKg)} Stange + 2 × {kg(sideKg)} = <span className="font-semibold text-text">{kg(r.loadedKg)}</span>
            </p>
          </>
        ) : null}
        {r.status === "approx" ? (
          <div className="rounded-xl bg-warning/10 px-3 py-2 text-[13px]">
            <p>{kg(weight)} geht mit deinen Scheiben nicht genau. Möglich:</p>
            <div className="mt-1.5 flex gap-2">
              {[r.lowerKg, r.upperKg].map((v) =>
                v === null ? null : (
                  <button key={v} type="button" onClick={() => change(v)} className="h-9 rounded-lg bg-surface-2 px-3 font-semibold tabular hover:bg-border">
                    {kg(v)}
                  </button>
                ),
              )}
            </div>
          </div>
        ) : r.status === "bar_only" ? (
          <p className="text-[15px]">Nur die Stange ({kg(barKg)}).</p>
        ) : r.status === "below_bar" ? (
          <p className="text-[15px]">Leichter als die Stange ({kg(barKg)}).</p>
        ) : r.status === "no_plates" ? (
          <p className="text-[15px]">Wähle unten aus, welche Scheiben du hast.</p>
        ) : null}
      </div>

      {canApply ? (
        <Button
          className="w-full"
          onClick={() => {
            dispatch({ type: "updateSet", exerciseId: target.exerciseId, setId: target.setId, patch: { weightKg: weight } });
            onDone();
          }}
        >
          {kg(weight)} für {target.label} übernehmen
        </Button>
      ) : target && target.weightKg === weight ? (
        <p className="text-center text-[13px] text-muted">Entspricht dem Gewicht in {target.label}.</p>
      ) : null}

      <div className="space-y-3 border-t border-border pt-4">
        <div>
          <p className="mb-2 text-[13px] font-medium">{barType === "ez_bar" ? "SZ-Stange" : "Langhantelstange"}</p>
          <Segmented
            name="Stangengewicht"
            options={BAR_WEIGHTS_KG.map((b) => ({ value: b, label: kg(b) }))}
            value={(BAR_WEIGHTS_KG as readonly number[]).includes(barKg) ? (barKg as (typeof BAR_WEIGHTS_KG)[number]) : BAR_WEIGHTS_KG[0]}
            onChange={(v) => setWorkoutPrefs(barType === "ez_bar" ? { ezBarKg: v } : { barKg: v })}
          />
        </div>
        <div>
          <p className="mb-2 text-[13px] font-medium">Vorhandene Scheiben (kg)</p>
          <ChipGroup
            name="Vorhandene Scheiben"
            options={PLATE_SIZES_KG.map((p) => ({ value: p, label: formatDecimalDe(p) }))}
            value={prefs.plates}
            onChange={(v) => setWorkoutPrefs({ plates: [...v].sort((a, b) => b - a) })}
          />
          <p className="mt-2 text-[12px] text-muted">Gespeichert auf diesem Gerät.</p>
        </div>
      </div>
    </div>
  );
}

/** Eine Stangenseite mit den Scheiben in Ladereihenfolge (groß innen). Größe nur zur Orientierung. */
function BarDiagram({ perSide }: { perSide: number[] }) {
  return (
    <div aria-hidden className="flex h-24 items-center rounded-xl bg-bg px-3">
      <span className="h-3 w-6 rounded-l bg-muted/50" />
      <span className="h-8 w-2 rounded-sm bg-muted/70" />
      <div className="relative flex h-full flex-1 items-center">
        <span className="absolute inset-x-0 top-1/2 h-2.5 -translate-y-1/2 rounded-r bg-muted/40" />
        <div className="relative flex items-center gap-[2px] pl-[2px]">
          {perSide.map((p, i) => (
            <span
              key={i}
              className={cn("rounded-[3px]", p >= 10 ? "bg-text/85" : "bg-text/55")}
              style={{ height: `${plateHeight(p)}px`, width: `${p >= 15 ? 14 : p >= 5 ? 11 : 8}px` }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function plateHeight(p: number): number {
  if (p >= 20) return 84;
  if (p >= 15) return 74;
  if (p >= 10) return 62;
  if (p >= 5) return 48;
  if (p >= 2.5) return 38;
  return 30;
}
