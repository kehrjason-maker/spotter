"use client";

/** Einstellungen des Ernährungsbereichs (Ernährung 2.0): verbrannte kcal, Mahlzeitenziele, Wasser, Schritte. */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { formatNumberDe } from "@/lib/dates";
import { validateMealTargets, type MealKcalTargets } from "@/lib/domain/nutrition/budget";
import type { NutritionSettings } from "@/lib/domain/nutrition/day-data";
import { MEAL_LABELS_DE, type MealSlot } from "@/lib/domain/nutrition/diary";
import { validateWaterGoal, validateGlass } from "@/lib/domain/nutrition/water";
import { parseDecimal } from "@/lib/domain/workout/session";
import { patchAllDays } from "@/lib/nutrition/day-store";
import { saveNutritionSettings } from "@/server/nutrition-actions";

const SLOTS: MealSlot[] = ["breakfast", "lunch", "dinner", "snack"];

type Msg = { tone: "success" | "danger"; text: string } | null;

async function persist(patch: Partial<NutritionSettings>, set: (s: NutritionSettings) => void): Promise<Msg> {
  const res = await saveNutritionSettings(patch).catch(() => ({ ok: false as const, message: "Keine Verbindung. Bitte später erneut versuchen." }));
  if (!res.ok) return { tone: "danger", text: res.message };
  set(res.settings);
  patchAllDays((d) => ({ ...d, settings: res.settings }));
  return { tone: "success", text: "Übernommen." };
}

export function GoalSettings({ initial, dayKcal }: { initial: NutritionSettings; dayKcal: number | null }) {
  const [settings, setSettings] = useState(initial);
  return (
    <div className="space-y-4">
      <BurnedToggle settings={settings} onSaved={setSettings} />
      <MealTargetsForm settings={settings} dayKcal={dayKcal} onSaved={setSettings} />
      <DailyGoalsForm settings={settings} onSaved={setSettings} />
    </div>
  );
}

function BurnedToggle({ settings, onSaved }: { settings: NutritionSettings; onSaved: (s: NutritionSettings) => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const on = settings.addBurnedKcal;
  return (
    <section className="rounded-card bg-surface p-4" aria-labelledby="burned-title">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 id="burned-title" className="text-[16px] font-semibold">
            Verbrannte Kalorien zum Budget addieren
          </h2>
          <p className="mt-1 text-[13px] text-muted">
            Standard: aus. Dein Kalorienziel enthält Training und Alltag bereits. Einschalten nur, wenn du zusätzliche Aktivitäten (z. B. Laufen) manuell erfasst und dafür mehr essen möchtest.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby="burned-title"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setMsg(await persist({ addBurnedKcal: !on }, onSaved));
            setBusy(false);
          }}
          className={cn("relative mt-1 h-8 w-14 shrink-0 rounded-full transition-colors", on ? "bg-primary" : "bg-surface-2")}
        >
          <span className={cn("absolute left-0 top-1 size-6 rounded-full bg-white shadow transition-transform", on ? "translate-x-7" : "translate-x-1")} />
        </button>
      </div>
      {msg?.tone === "danger" ? <p className="mt-2 text-sm text-danger">{msg.text}</p> : null}
    </section>
  );
}

function MealTargetsForm({ settings, dayKcal, onSaved }: { settings: NutritionSettings; dayKcal: number | null; onSaved: (s: NutritionSettings) => void }) {
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(SLOTS.map((s) => [s, settings.mealKcalTargets?.[s] ? String(settings.mealKcalTargets[s]) : ""])));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const sum = SLOTS.reduce((s, k) => s + (parseDecimal(vals[k]) ?? 0), 0);
  return (
    <form
      className="rounded-card bg-surface p-4"
      aria-labelledby="meal-targets-title"
      onSubmit={async (e) => {
        e.preventDefault();
        const t: Partial<Record<MealSlot, number | null>> = {};
        for (const s of SLOTS) {
          const raw = vals[s].trim();
          if (!raw) continue;
          const v = parseDecimal(raw);
          if (v === undefined || v === null) return setMsg({ tone: "danger", text: "Bitte nur ganze Zahlen eingeben." });
          t[s] = Math.round(v);
        }
        const problem = validateMealTargets(t, dayKcal);
        if (problem) return setMsg({ tone: "danger", text: problem });
        setBusy(true);
        setMsg(await persist({ mealKcalTargets: Object.keys(t).length ? (t as MealKcalTargets) : null }, onSaved));
        setBusy(false);
      }}
    >
      <h2 id="meal-targets-title" className="text-[16px] font-semibold">
        Kalorienziel je Mahlzeit <span className="text-[13px] font-normal text-muted">(optional)</span>
      </h2>
      <p className="mt-1 text-[13px] text-muted">Leer lassen = kein Mahlzeitenziel. Makroziele der Mahlzeit ergeben sich anteilig aus deinem Tagesziel.</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {SLOTS.map((s) => (
          <Field key={s} label={`${MEAL_LABELS_DE[s]} (kcal)`} htmlFor={`mt-${s}`}>
            <Input id={`mt-${s}`} value={vals[s]} onChange={(e) => setVals((v) => ({ ...v, [s]: e.target.value }))} inputMode="numeric" />
          </Field>
        ))}
      </div>
      <p className="mt-2 text-[13px] text-muted tabular">
        Summe {formatNumberDe(sum)} kcal{dayKcal ? ` von ${formatNumberDe(dayKcal)} kcal Tagesziel` : ""}
      </p>
      {msg ? <p className={cn("mt-2 text-sm", msg.tone === "danger" ? "text-danger" : "text-primary")}>{msg.text}</p> : null}
      <Button type="submit" variant="secondary" className="mt-3 w-full" disabled={busy}>
        Mahlzeitenziele übernehmen
      </Button>
    </form>
  );
}

function DailyGoalsForm({ settings, onSaved }: { settings: NutritionSettings; onSaved: (s: NutritionSettings) => void }) {
  const [vals, setVals] = useState({ water: settings.waterGoalMl ? String(settings.waterGoalMl) : "", glass: String(settings.glassMl), steps: settings.stepGoal ? String(settings.stepGoal) : "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  return (
    <form
      className="rounded-card bg-surface p-4"
      aria-labelledby="daily-goals-title"
      onSubmit={async (e) => {
        e.preventDefault();
        const num = (raw: string) => (raw.trim() ? parseDecimal(raw.trim()) : null);
        const water = num(vals.water);
        const glass = num(vals.glass);
        const steps = num(vals.steps);
        if (water === undefined || glass === undefined || steps === undefined || glass === null) return setMsg({ tone: "danger", text: "Bitte nur Zahlen eingeben." });
        const problem = (water !== null ? validateWaterGoal(Math.round(water)) : null) ?? validateGlass(Math.round(glass)) ?? (steps !== null && (steps < 500 || steps > 100000) ? "Schrittziel zwischen 500 und 100.000." : null);
        if (problem) return setMsg({ tone: "danger", text: problem });
        setBusy(true);
        setMsg(await persist({ waterGoalMl: water === null ? null : Math.round(water), glassMl: Math.round(glass), stepGoal: steps === null ? null : Math.round(steps) }, onSaved));
        setBusy(false);
      }}
    >
      <h2 id="daily-goals-title" className="text-[16px] font-semibold">
        Wasser und Schritte
      </h2>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Field label="Wasserziel (ml)" htmlFor="g-water" optional>
          <Input id="g-water" value={vals.water} onChange={(e) => setVals((v) => ({ ...v, water: e.target.value }))} inputMode="numeric" />
        </Field>
        <Field label="Glasgröße (ml)" htmlFor="g-glass">
          <Input id="g-glass" value={vals.glass} onChange={(e) => setVals((v) => ({ ...v, glass: e.target.value }))} inputMode="numeric" />
        </Field>
        <Field label="Schrittziel" htmlFor="g-steps" optional>
          <Input id="g-steps" value={vals.steps} onChange={(e) => setVals((v) => ({ ...v, steps: e.target.value }))} inputMode="numeric" />
        </Field>
      </div>
      {msg ? <p className={cn("mt-2 text-sm", msg.tone === "danger" ? "text-danger" : "text-primary")}>{msg.text}</p> : null}
      <Button type="submit" variant="secondary" className="mt-3 w-full" disabled={busy}>
        Übernehmen
      </Button>
    </form>
  );
}
