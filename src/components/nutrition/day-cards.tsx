"use client";

import { Activity, Droplet, NotebookPen, Plus, Scale, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { IconTile } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { WeightForm } from "@/components/progress/weight-form";
import { cn } from "@/lib/cn";
import { formatDateDe, formatDecimalDe, formatNumberDe } from "@/lib/dates";
import { ACTIVITY_KINDS, ACTIVITY_LABELS_DE, ACTIVITY_MET, buildActivity, estimateActivityKcal, type ActivityKind, type ActivityLog } from "@/lib/domain/nutrition/activity";
import type { DayNote, NutritionDayData, NutritionSettings } from "@/lib/domain/nutrition/day-data";
import { litres, validateGlass, validateWaterAmount, validateWaterGoal, waterTotal } from "@/lib/domain/nutrition/water";
import { parseDecimal } from "@/lib/domain/workout/session";
import { patchAllDays, patchDay, refreshDay } from "@/lib/nutrition/day-store";
import { addWater, deleteActivity, deleteDayNote, deleteWater, saveActivity, saveDayNote, saveNutritionSettings, updateWater } from "@/server/nutrition-actions";
import { Bar } from "./parts";

function CardShell({ icon, title, value, onOpen, children, testId }: { icon: React.ReactNode; title: string; value?: React.ReactNode; onOpen: () => void; children?: React.ReactNode; testId?: string }) {
  return (
    <section className="rounded-card bg-surface p-3" data-testid={testId}>
      <button type="button" onClick={onOpen} className="flex w-full items-center gap-3 rounded-xl text-left" aria-label={`${title} öffnen`}>
        <IconTile>{icon}</IconTile>
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-semibold">{title}</span>
          {value ? <span className="block truncate text-[13px] text-muted tabular">{value}</span> : null}
        </span>
      </button>
      {children}
    </section>
  );
}

const ml = (v: number) => `${formatNumberDe(v)} ml`;
const l = (v: number) => `${formatDecimalDe(litres(v), 2)} l`;

// ───────────── Wasser ─────────────

export function WaterCard({ day }: { day: NutritionDayData }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const total = waterTotal(day.water);
  const goal = day.settings.waterGoalMl;
  const glass = day.settings.glassMl;
  const add = async (amount: number) => {
    setError(null);
    const tmp = `tmp-${crypto.randomUUID()}`;
    const undo = patchDay(day.date, (d) => ({ ...d, water: [...d.water, { id: tmp, date: d.date, amountMl: amount, createdAt: new Date().toISOString() }] }));
    if ("vibrate" in navigator) navigator.vibrate?.(10);
    const res = await addWater(day.date, amount).catch(() => ({ ok: false as const, message: "Keine Verbindung. Nicht gespeichert." }));
    if (!res.ok) {
      undo();
      setError(res.message);
      return;
    }
    patchDay(day.date, (d) => ({ ...d, water: d.water.map((w) => (w.id === tmp ? { ...w, id: res.id, createdAt: res.createdAt } : w)) }));
  };
  return (
    <CardShell
      testId="water-card"
      icon={<Droplet size={18} />}
      title="Wasser"
      onOpen={() => setOpen(true)}
      value={
        <>
          <span className="font-semibold text-text" data-testid="water-total">
            {l(total)}
          </span>
          {goal ? ` von ${l(goal)}` : day.target?.waterMl ? ` · Orientierung ${l(day.target.waterMl)}` : ""}
        </>
      }
    >
      {goal ? <Bar value={total} target={goal} label="Wasser" className="mt-3" /> : null}
      <div className="mt-3 flex gap-2">
        <Button size="sm" variant="secondary" className="flex-1" onClick={() => void add(glass)}>
          <Plus className="size-4" /> {ml(glass)}
        </Button>
        {glass !== 500 ? (
          <Button size="sm" variant="secondary" className="flex-1" onClick={() => void add(500)}>
            <Plus className="size-4" /> 500 ml
          </Button>
        ) : null}
        <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
          Andere
        </Button>
      </div>
      {error ? (
        <p className="mt-2 text-[13px] text-danger" role="alert">
          {error}
        </p>
      ) : null}
      <Sheet open={open} onClose={() => setOpen(false)} title="Wasser">
        {open ? <WaterSheet day={day} onAdd={add} /> : null}
      </Sheet>
    </CardShell>
  );
}

function WaterSheet({ day, onAdd }: { day: NutritionDayData; onAdd: (ml: number) => Promise<void> }) {
  const [amount, setAmount] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; value: string } | null>(null);
  return (
    <div className="space-y-5 pb-2">
      <form
        className="flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          const v = parseDecimal(amount);
          const problem = validateWaterAmount(v ?? null);
          if (problem) return setMessage(problem);
          setMessage(null);
          setAmount("");
          await onAdd(v!);
        }}
      >
        <div className="relative flex-1">
          <Input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="numeric" placeholder="Menge" aria-label="Wassermenge in ml" className="pr-10" />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">ml</span>
        </div>
        <Button type="submit">Hinzufügen</Button>
      </form>
      {message ? <p className="-mt-3 text-sm text-danger">{message}</p> : null}

      <div>
        <p className="mb-1 text-[13px] font-semibold text-muted">Einträge</p>
        {day.water.length ? (
          <ul className="divide-y divide-border rounded-xl border border-border">
            {day.water.map((w) => (
              <li key={w.id} className="flex min-h-12 items-center gap-2 px-3">
                {editing?.id === w.id ? (
                  <form
                    className="flex flex-1 items-center gap-2 py-1.5"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const v = parseDecimal(editing.value);
                      const problem = validateWaterAmount(v ?? null);
                      if (problem) return setMessage(problem);
                      setEditing(null);
                      const undo = patchDay(day.date, (d) => ({ ...d, water: d.water.map((x) => (x.id === w.id ? { ...x, amountMl: v! } : x)) }));
                      const res = await updateWater(w.id, v!).catch(() => ({ ok: false as const, message: "Keine Verbindung." }));
                      if (!res.ok) {
                        undo();
                        setMessage(res.message);
                      }
                    }}
                  >
                    <Input value={editing.value} onChange={(e) => setEditing({ ...editing, value: e.target.value })} inputMode="numeric" aria-label="Menge ändern" autoFocus className="h-10" />
                    <Button size="sm" type="submit">
                      OK
                    </Button>
                  </form>
                ) : (
                  <>
                    <button type="button" className="flex-1 py-3 text-left text-[15px] tabular" onClick={() => !w.id.startsWith("tmp-") && setEditing({ id: w.id, value: String(w.amountMl) })} aria-label={`${ml(w.amountMl)} ändern`}>
                      {ml(w.amountMl)}
                      <span className="ml-2 text-[12px] text-muted">{new Date(w.createdAt).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`${ml(w.amountMl)} löschen`}
                      disabled={w.id.startsWith("tmp-")}
                      className="grid size-11 place-items-center rounded-full text-muted hover:bg-surface-2"
                      onClick={async () => {
                        const undo = patchDay(day.date, (d) => ({ ...d, water: d.water.filter((x) => x.id !== w.id) }));
                        const res = await deleteWater(w.id).catch(() => ({ ok: false as const, message: "Keine Verbindung." }));
                        if (!res.ok) {
                          undo();
                          setMessage(res.message);
                        }
                      }}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">Noch nichts eingetragen.</p>
        )}
      </div>

      <SettingsForm
        settings={day.settings}
        fields={[
          { key: "waterGoalMl", label: "Tagesziel (ml)", optional: true, validate: (v) => validateWaterGoal(v) },
          { key: "glassMl", label: "Glasgröße (ml)", validate: (v) => (v === null ? "Bitte eine Glasgröße angeben." : validateGlass(v)) },
        ]}
      />
      <p className="text-[12px] text-muted">Gezählt wird nur eingetragenes Wasser. Wasser aus Lebensmitteln schätzt Spotter nicht.</p>
    </div>
  );
}

/** Zahlen-Einstellungen (optimistisch für alle geladenen Tage). */
function SettingsForm({ settings, fields }: { settings: NutritionSettings; fields: { key: "waterGoalMl" | "glassMl" | "stepGoal"; label: string; optional?: boolean; validate: (v: number | null) => string | null }[] }) {
  const [vals, setVals] = useState(() => Object.fromEntries(fields.map((f) => [f.key, settings[f.key] === null ? "" : String(settings[f.key])])) as Record<string, string>);
  const [message, setMessage] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="space-y-3 rounded-xl border border-border p-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const patch: Partial<NutritionSettings> = {};
        for (const f of fields) {
          const raw = vals[f.key].trim();
          const v = raw ? parseDecimal(raw) : null;
          if (raw && (v === undefined || v === null)) return setMessage({ tone: "danger", text: "Bitte nur Zahlen eingeben." });
          const problem = f.validate(v ?? null);
          if (problem) return setMessage({ tone: "danger", text: problem });
          (patch as Record<string, number | null>)[f.key] = v ?? null;
        }
        setBusy(true);
        const res = await saveNutritionSettings(patch).catch(() => ({ ok: false as const, message: "Keine Verbindung." }));
        setBusy(false);
        if (!res.ok) return setMessage({ tone: "danger", text: res.message });
        patchAllDays((d) => ({ ...d, settings: res.settings }));
        setMessage({ tone: "success", text: "Gespeichert." });
      }}
    >
      <div className="grid grid-cols-2 gap-2">
        {fields.map((f) => (
          <Field key={f.key} label={f.label} htmlFor={`set-${f.key}`} optional={f.optional}>
            <Input id={`set-${f.key}`} value={vals[f.key]} onChange={(e) => setVals((v) => ({ ...v, [f.key]: e.target.value }))} inputMode="numeric" />
          </Field>
        ))}
      </div>
      {message ? <p className={cn("text-sm", message.tone === "danger" ? "text-danger" : "text-primary")}>{message.text}</p> : null}
      <Button type="submit" size="sm" variant="secondary" className="w-full" disabled={busy}>
        Einstellungen speichern
      </Button>
    </form>
  );
}

// ───────────── Aktivitäten ─────────────

export function ActivityCard({ day, steps }: { day: NutritionDayData; steps: number | null }) {
  const [edit, setEdit] = useState<ActivityLog | "new" | "settings" | null>(null);
  const kcal = day.activities.reduce((s, a) => s + (a.kcal ?? 0), 0);
  const parts = [
    steps !== null ? `${formatNumberDe(steps)}${day.settings.stepGoal ? ` / ${formatNumberDe(day.settings.stepGoal)}` : ""} Schritte` : null,
    kcal ? `${formatNumberDe(kcal)} kcal` : null,
  ].filter(Boolean);
  return (
    <CardShell testId="activity-card" icon={<Activity size={18} />} title="Aktivitäten" onOpen={() => setEdit(day.activities.length ? "settings" : "new")} value={parts.length ? parts.join(" · ") : "Noch nichts eingetragen"}>
      {day.settings.stepGoal && steps !== null ? <Bar value={steps} target={day.settings.stepGoal} label="Schritte" className="mt-3" /> : null}
      {day.activities.length ? (
        <ul className="mt-2 divide-y divide-border">
          {day.activities.map((a) => (
            <li key={a.id}>
              <button type="button" onClick={() => setEdit(a)} className="flex min-h-11 w-full items-center gap-2 py-1.5 text-left text-[14px]">
                <span className="min-w-0 flex-1 truncate">
                  {a.label ?? ACTIVITY_LABELS_DE[a.kind]}
                  <span className="text-muted">
                    {[a.durationMin ? ` · ${a.durationMin} min` : "", a.distanceKm ? ` · ${formatDecimalDe(a.distanceKm, 2)} km` : "", a.steps ? ` · ${formatNumberDe(a.steps)} Schritte` : ""].join("")}
                  </span>
                </span>
                <span className="shrink-0 text-[13px] text-muted tabular">{a.kcal !== null ? `${a.kcalMethod === "met" ? "≈ " : ""}${formatNumberDe(a.kcal)} kcal` : ""}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <Button size="sm" variant="secondary" className="mt-3 w-full" onClick={() => setEdit("new")}>
        <Plus className="size-4" /> Aktivität
      </Button>
      <Sheet open={edit !== null} onClose={() => setEdit(null)} title={edit === "settings" ? "Aktivitäten" : edit === "new" ? "Aktivität hinzufügen" : "Aktivität bearbeiten"}>
        {edit === "settings" ? (
          <div className="space-y-4 pb-2">
            <Button className="w-full" onClick={() => setEdit("new")}>
              <Plus className="size-4" /> Aktivität hinzufügen
            </Button>
            <SettingsForm settings={day.settings} fields={[{ key: "stepGoal", label: "Schrittziel", optional: true, validate: (v) => (v === null || (Number.isInteger(v) && v >= 500 && v <= 100000) ? null : "Schrittziel zwischen 500 und 100.000.") }]} />
            <ActivityInfo />
          </div>
        ) : edit ? (
          <ActivityForm key={edit === "new" ? "new" : edit.id} day={day} existing={edit === "new" ? null : edit} onDone={() => setEdit(null)} />
        ) : null}
      </Sheet>
    </CardShell>
  );
}

function ActivityInfo() {
  return (
    <p className="text-[12px] text-muted">
      Trainings aus Spotter stecken schon in deinem Kalorienziel und werden hier nicht noch einmal gezählt. Automatischer Import aus Apple Health, Health Connect oder Garmin ist noch nicht verfügbar.
    </p>
  );
}

function ActivityForm({ day, existing, onDone }: { day: NutritionDayData; existing: ActivityLog | null; onDone: () => void }) {
  const [kind, setKind] = useState<ActivityKind>(existing?.kind ?? "walk");
  const s = (v: number | null | undefined) => (v === null || v === undefined ? "" : formatDecimalDe(v, 2));
  const [vals, setVals] = useState({ duration: s(existing?.durationMin), distance: s(existing?.distanceKm), steps: existing?.steps ? String(existing.steps) : "", kcal: existing?.kcalMethod === "user" ? s(existing.kcal) : "", label: existing?.label ?? "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [id] = useState(() => existing?.id ?? crypto.randomUUID());
  const num = (v: string) => (v.trim() ? parseDecimal(v) : null);
  const weightKg = day.weight?.kg ?? null;
  const estimate = vals.kcal.trim() ? null : estimateActivityKcal(kind, num(vals.duration) ?? null, weightKg);
  const met = ACTIVITY_MET[kind];
  const set = (k: keyof typeof vals) => (e: React.ChangeEvent<HTMLInputElement>) => setVals((v) => ({ ...v, [k]: e.target.value }));
  return (
    <form
      className="space-y-4 pb-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const parsed = { duration: num(vals.duration), distance: num(vals.distance), steps: num(vals.steps), kcal: num(vals.kcal) };
        if (Object.values(parsed).some((v) => v === undefined)) return setError("Bitte nur Zahlen eingeben.");
        let a: ActivityLog;
        try {
          a = buildActivity({ kind, label: vals.label, durationMin: parsed.duration, distanceKm: parsed.distance, steps: parsed.steps, kcal: parsed.kcal }, { id, date: day.date, weightKg });
        } catch (err) {
          return setError((err as Error).message);
        }
        setBusy(true);
        setError(null);
        const undo = patchDay(day.date, (d) => ({ ...d, activities: existing ? d.activities.map((x) => (x.id === a.id ? a : x)) : [...d.activities.filter((x) => x.id !== a.id), a] }));
        const res = await saveActivity(a).catch(() => ({ ok: false as const, message: "Keine Verbindung. Nicht gespeichert." }));
        setBusy(false);
        if (!res.ok) {
          undo();
          return setError(res.message);
        }
        onDone();
      }}
    >
      <div role="radiogroup" aria-label="Art" className="flex flex-wrap gap-2">
        {ACTIVITY_KINDS.map((k) => (
          <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className={cn("h-10 rounded-full px-3.5 text-sm font-medium", kind === k ? "bg-text text-bg" : "bg-surface-2 text-muted")}>
            {ACTIVITY_LABELS_DE[k]}
          </button>
        ))}
      </div>
      {kind === "other" ? (
        <Field label="Bezeichnung" htmlFor="act-label" optional>
          <Input id="act-label" value={vals.label} onChange={set("label")} maxLength={60} placeholder="z. B. Schwimmen" />
        </Field>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        {kind !== "steps" ? (
          <Field label="Dauer (min)" htmlFor="act-duration">
            <Input id="act-duration" value={vals.duration} onChange={set("duration")} inputMode="numeric" />
          </Field>
        ) : null}
        {kind === "walk" || kind === "run" || kind === "bike" || kind === "other" ? (
          <Field label="Strecke (km)" htmlFor="act-distance" optional>
            <Input id="act-distance" value={vals.distance} onChange={set("distance")} inputMode="decimal" />
          </Field>
        ) : null}
        {kind === "walk" || kind === "run" || kind === "steps" ? (
          <Field label="Schritte" htmlFor="act-steps" optional={kind !== "steps"}>
            <Input id="act-steps" value={vals.steps} onChange={set("steps")} inputMode="numeric" />
          </Field>
        ) : null}
        {kind !== "steps" ? (
          <Field label="Kalorien (kcal)" htmlFor="act-kcal" optional>
            <Input id="act-kcal" value={vals.kcal} onChange={set("kcal")} inputMode="numeric" placeholder={estimate !== null ? `≈ ${estimate}` : ""} />
          </Field>
        ) : null}
      </div>
      {kind !== "steps" ? (
        <p className="text-[12px] text-muted">
          {vals.kcal.trim()
            ? "Eigene Angabe (z. B. von deiner Uhr)."
            : estimate !== null
              ? `Ohne eigene Angabe: ≈ ${estimate} kcal geschätzt (MET ${formatDecimalDe(met!.met, 1)}, ${met!.description}, Mehrverbrauch über dem Ruheumsatz, ${formatDecimalDe(weightKg!, 1)} kg).`
              : met && !weightKg
                ? "Für eine Schätzung fehlt ein Körpergewicht. Trage Gewicht oder Kalorien ein."
                : met
                  ? "Mit Dauer schätzt Spotter die Kalorien."
                  : "Ohne Kalorienangabe zählt diese Aktivität nicht zu den verbrannten Kalorien."}
        </p>
      ) : (
        <p className="text-[12px] text-muted">Aus Schritten allein schätzt Spotter keine Kalorien.</p>
      )}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <div className="flex gap-2">
        {existing ? (
          <Button
            type="button"
            variant="danger"
            onClick={async () => {
              const undo = patchDay(day.date, (d) => ({ ...d, activities: d.activities.filter((x) => x.id !== existing.id) }));
              const res = await deleteActivity(existing.id).catch(() => ({ ok: false as const, message: "Keine Verbindung." }));
              if (!res.ok) {
                undo();
                return setError(res.message);
              }
              onDone();
            }}
          >
            Löschen
          </Button>
        ) : null}
        <Button type="submit" className="flex-1" disabled={busy}>
          {busy ? "Wird gespeichert …" : "Speichern"}
        </Button>
      </div>
      <ActivityInfo />
    </form>
  );
}

// ───────────── Gewicht ─────────────

export function WeightCard({ day }: { day: NutritionDayData }) {
  const [open, setOpen] = useState(false);
  const w = day.weight;
  return (
    <CardShell
      testId="weight-card"
      icon={<Scale size={18} />}
      title="Gewicht"
      onOpen={() => setOpen(true)}
      value={
        w ? (
          <>
            <span className="font-semibold text-text">{formatDecimalDe(w.kg, 1)} kg</span> · {formatDateDe(w.date)}
            {day.targetWeightKg ? ` · Ziel ${formatDecimalDe(day.targetWeightKg, 1)} kg` : ""}
          </>
        ) : (
          "Noch keine Messung"
        )
      }
    >
      <Sheet open={open} onClose={() => setOpen(false)} title="Gewicht eintragen">
        {open ? (
          <div className="space-y-3 pb-2">
            <WeightForm withDate today={day.today} onSaved={() => void refreshDay(day.date).catch(() => undefined)} />
            <p className="text-[12px] text-muted">Gleiches Datum noch einmal eintragen korrigiert die Messung. Es sind dieselben Daten wie im Fortschritt.</p>
            <Link href="/progress" className="flex min-h-11 items-center justify-center rounded-xl bg-surface-2 text-sm font-semibold">
              Verlauf im Fortschritt
            </Link>
          </div>
        ) : null}
      </Sheet>
    </CardShell>
  );
}

// ───────────── Notizen ─────────────

const RATINGS: { key: "wellbeing" | "hunger" | "energy" | "digestion"; label: string }[] = [
  { key: "wellbeing", label: "Wohlbefinden" },
  { key: "hunger", label: "Hunger" },
  { key: "energy", label: "Energie" },
  { key: "digestion", label: "Verdauung" },
];

export function NoteCard({ day }: { day: NutritionDayData }) {
  const [open, setOpen] = useState(false);
  const n = day.note;
  const summary = n ? [n.body, ...RATINGS.filter((r) => n[r.key] !== null).map((r) => `${r.label} ${n[r.key]}/5`)].filter(Boolean).join(" · ") : null;
  return (
    <CardShell testId="note-card" icon={<NotebookPen size={18} />} title="Notiz" onOpen={() => setOpen(true)} value={summary ?? "Notiz hinzufügen"}>
      <Sheet open={open} onClose={() => setOpen(false)} title="Notiz zum Tag">
        {open ? <NoteForm day={day} onDone={() => setOpen(false)} /> : null}
      </Sheet>
    </CardShell>
  );
}

function NoteForm({ day, onDone }: { day: NutritionDayData; onDone: () => void }) {
  const [note, setNote] = useState<DayNote>(day.note ?? { date: day.date, body: "", wellbeing: null, hunger: null, energy: null, digestion: null });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="space-y-4 pb-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const clean: DayNote = { ...note, body: note.body?.trim() || null };
        const empty = !clean.body && RATINGS.every((r) => clean[r.key] === null);
        const undo = patchDay(day.date, (d) => ({ ...d, note: empty ? null : clean }));
        const res = await saveDayNote(clean).catch(() => ({ ok: false as const, message: "Keine Verbindung. Nicht gespeichert." }));
        setBusy(false);
        if (!res.ok) {
          undo();
          return setError(res.message);
        }
        onDone();
      }}
    >
      {RATINGS.map((r) => (
        <div key={r.key}>
          <p className="mb-1.5 text-sm font-medium">{r.label}</p>
          <div role="radiogroup" aria-label={r.label} className="grid grid-cols-5 gap-1.5">
            {[1, 2, 3, 4, 5].map((v) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={note[r.key] === v}
                aria-label={`${r.label} ${v} von 5`}
                onClick={() => setNote((x) => ({ ...x, [r.key]: x[r.key] === v ? null : v }))}
                className={cn("h-10 rounded-xl text-sm font-semibold tabular", note[r.key] === v ? "bg-primary text-on-primary" : "bg-surface-2 text-muted")}
              >
                {v}
              </button>
            ))}
          </div>
        </div>
      ))}
      <p className="-mt-2 text-[12px] text-muted">1 = sehr niedrig, 5 = sehr hoch. Antippen wählt ab.</p>
      <Field label="Notiz" htmlFor="note-body" optional>
        <textarea
          id="note-body"
          value={note.body ?? ""}
          onChange={(e) => setNote((x) => ({ ...x, body: e.target.value }))}
          maxLength={2000}
          rows={4}
          className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-[16px] focus:border-primary focus:outline-none"
          placeholder="z. B. Training, Schlaf, Besonderheiten"
        />
      </Field>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <div className="flex gap-2">
        {day.note ? (
          <Button
            type="button"
            variant="danger"
            onClick={async () => {
              const undo = patchDay(day.date, (d) => ({ ...d, note: null }));
              const res = await deleteDayNote(day.date).catch(() => ({ ok: false as const, message: "Keine Verbindung." }));
              if (!res.ok) {
                undo();
                return setError(res.message);
              }
              onDone();
            }}
          >
            Löschen
          </Button>
        ) : null}
        <Button type="submit" className="flex-1" disabled={busy}>
          Speichern
        </Button>
      </div>
      <p className="text-[12px] text-muted">Notizen sind privat und nur für dich sichtbar.</p>
    </form>
  );
}
