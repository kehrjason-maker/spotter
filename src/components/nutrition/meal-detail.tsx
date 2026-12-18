"use client";

/**
 * Mahlzeitendetail (Ernährung 2.0): Übersicht der Einträge einer Mahlzeit, Bearbeitungsmodus mit
 * Mehrfachauswahl (Löschen, Kopieren, Als Mahlzeit speichern) und Einstieg ins Erfassen.
 */
import { Check, ChevronRight, Copy, Save, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { UndoToast } from "@/components/ui/undo-toast";
import { cn } from "@/lib/cn";
import { addDays, formatNumberDe } from "@/lib/dates";
import { mealTarget } from "@/lib/domain/nutrition/budget";
import { itemFromEntry as collectionItem } from "@/lib/domain/nutrition/collections";
import type { NutritionDayData } from "@/lib/domain/nutrition/day-data";
import { MEAL_LABELS_DE, MEAL_SLOTS, copyEntries, deleteEntry, mergeEntries, rescaleEntry, type DiaryEntry, type MealSlot } from "@/lib/domain/nutrition/diary";
import { sumNutrients } from "@/lib/domain/nutrition/nutrients";
import { mergePortions } from "@/lib/domain/nutrition/portions";
import { useNutritionDay } from "@/lib/nutrition/day-store";
import { useMyPortions } from "@/lib/nutrition/my-portions";
import { saveEntries, useDiaryStore } from "@/lib/nutrition/store";
import { saveCollection } from "@/server/collection-actions";
import { getDiaryDay } from "@/server/food-actions";
import { amountText } from "./add-food-sheet";
import { CalendarSheet } from "./calendar-sheet";
import { AmountEditor, FoodDetailSheet, foodFromEntry } from "./food-detail";
import { addHref, dayLabel } from "./overview";
import { Bar, BottomBar, FocusHeader, MEAL_ICONS, useBack } from "./parts";

const uuid = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();
const sameMeal = (e: DiaryEntry, slot: MealSlot, label: string | null) => e.slot === slot && (slot !== "custom" || (e.label ?? null) === label);

export function MealDetail({ initial, date, today: todayProp, slot, label }: { initial: NutritionDayData | null; date: string; today: string; slot: MealSlot; label: string | null }) {
  const { day, error, reload } = useNutritionDay(date, initial);
  const { pending } = useDiaryStore();
  const mealName = slot === "custom" ? (label ?? MEAL_LABELS_DE.custom) : MEAL_LABELS_DE[slot];
  const today = day?.today ?? todayProp;
  const back = useBack(`/nutrition${date === today ? "" : `?date=${date}`}`);
  const allEntries = useMemo(() => (day ? mergeEntries(day.entries, pending).filter((e) => e.date === date && !e.deletedAt) : []), [day, pending, date]);
  const entries = allEntries.filter((e) => sameMeal(e, slot, label));
  const [editMode, setEditing] = useState(false);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [detail, setDetail] = useState<DiaryEntry | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [copying, setCopying] = useState(false);
  const [saving, setSaving] = useState(false);
  const [undo, setUndo] = useState<{ text: string; restore: DiaryEntry[] } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const Icon = MEAL_ICONS[slot];

  // Ausgewählte, die es nicht mehr gibt (z. B. auf anderem Gerät gelöscht), fallen heraus.
  const live = new Set(entries.map((e) => e.id));
  const selected = entries.filter((e) => checked.has(e.id));
  // Letzten Eintrag gelöscht: Bearbeiten endet von selbst (leere Mahlzeit).
  const editing = editMode && entries.length > 0;

  const sum = sumNutrients(entries.map((e) => ({ ...e.nutrients, sugarG: null, saturatedFatG: null, saltG: null })));
  const selSum = sumNutrients(selected.map((e) => ({ ...e.nutrients, sugarG: null, saturatedFatG: null, saltG: null })));
  const target = day ? mealTarget(slot, day.settings.mealKcalTargets, day.target ? { kcal: day.target.kcal, proteinG: day.target.proteinG, carbsG: day.target.carbsG, fatG: day.target.fatG } : null) : null;

  const customLabels = [...new Set(allEntries.filter((e) => e.slot === "custom" && e.label).map((e) => e.label as string))];
  const slots = [...MEAL_SLOTS.filter((s) => s !== "custom").map((s) => ({ slot: s, label: null, name: MEAL_LABELS_DE[s] })), ...customLabels.map((l) => ({ slot: "custom" as MealSlot, label: l, name: l }))];

  function remove(list: DiaryEntry[]) {
    if (!list.length) return;
    const now = nowIso();
    saveEntries(list.map((e) => deleteEntry(e, now)));
    setUndo({ text: list.length === 1 ? `„${list[0].name}“ gelöscht` : `${list.length} Lebensmittel gelöscht`, restore: list });
    setChecked(new Set());
  }

  const toggle = (id: string) =>
    setChecked((c) => {
      const n = new Set([...c].filter((x) => live.has(x)));
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div className="pb-32">
      <FocusHeader
        title={mealName}
        subtitle={dayLabel(date, today)}
        onBack={back}
        right={
          entries.length ? (
            <button
              type="button"
              onClick={() => {
                setEditing((e) => !e);
                setChecked(new Set());
              }}
              className="h-10 rounded-full px-3 text-[15px] font-semibold text-primary hover:bg-surface-2"
            >
              {editing ? "Fertig" : "Bearbeiten"}
            </button>
          ) : null
        }
      />

      {error && !day ? (
        <Notice tone="warning" className="mt-4">
          {error}{" "}
          <button type="button" className="font-semibold underline" onClick={reload}>
            Erneut versuchen
          </button>
        </Notice>
      ) : null}
      {!day && !error ? <div className="mt-4 h-40 animate-pulse rounded-card bg-surface" role="status" aria-label="Lädt" /> : null}

      {day ? (
        <>
          {/* Nährwerte 2×2 */}
          <section className="mt-4 grid grid-cols-2 gap-2" aria-label="Nährwerte der Mahlzeit">
            {(
              [
                ["Kalorien", sum.totals.kcal, target?.kcal, "kcal", 0, "kcal"],
                ["Kohlenhydrate", sum.totals.carbsG, target?.carbsG, "g", 1, "carbsG"],
                ["Eiweiß", sum.totals.proteinG, target?.proteinG, "g", 1, "proteinG"],
                ["Fett", sum.totals.fatG, target?.fatG, "g", 1, "fatG"],
              ] as const
            ).map(([l, v, t, u, d, k]) => (
              <div key={l} className="rounded-card bg-surface p-3" data-testid={`meal-${k}`}>
                <p className="text-[12px] text-muted">{l}</p>
                <p className="text-[18px] font-semibold tabular">
                  {formatNumberDe(v, d && v > 0 && v < 100 ? d : 0)}
                  <span className="text-[13px] font-normal text-muted">{t ? ` / ${formatNumberDe(t)} ${u}` : ` ${u}`}</span>
                </p>
                {t ? <Bar value={v} target={t} label={`${l} der Mahlzeit`} className="mt-2" /> : null}
                {sum.missing[k] ? <p className="mt-1 text-[11px] text-warning">{sum.missing[k]} ohne Angabe</p> : null}
              </div>
            ))}
          </section>
          {target ? <p className="mt-2 text-[12px] text-muted">Mahlzeitenziel aus deinen Einstellungen; Makros anteilig vom Tagesziel.</p> : null}

          {/* Einträge */}
          {entries.length ? (
            <section className="mt-5" aria-label="Lebensmittel">
              {editing ? (
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="text-[13px] text-muted tabular" aria-live="polite">
                    {selected.length} ausgewählt · {formatNumberDe(selSum.totals.kcal)} kcal
                  </p>
                  <button
                    type="button"
                    className="h-9 rounded-full px-3 text-[14px] font-medium text-primary"
                    onClick={() => setChecked(selected.length === entries.length ? new Set() : new Set(entries.map((e) => e.id)))}
                  >
                    {selected.length === entries.length ? "Auswahl aufheben" : "Alle auswählen"}
                  </button>
                </div>
              ) : null}
              <ul className="divide-y divide-border overflow-hidden rounded-card bg-surface">
                {entries.map((e) => (
                  <li key={e.id}>
                    <button
                      type="button"
                      onClick={() => (editing ? toggle(e.id) : setDetail(e))}
                      className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-surface-2"
                      aria-label={editing ? `${e.name} ${checked.has(e.id) ? "abwählen" : "auswählen"}` : `${e.name} bearbeiten`}
                      role={editing ? "checkbox" : undefined}
                      aria-checked={editing ? checked.has(e.id) : undefined}
                    >
                      {editing ? (
                        <span className={cn("grid size-6 shrink-0 place-items-center rounded-full border-2", checked.has(e.id) ? "border-primary bg-primary text-on-primary" : "border-border")} aria-hidden>
                          {checked.has(e.id) ? <Check className="size-3.5" strokeWidth={3} /> : null}
                        </span>
                      ) : null}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-medium">{e.name}</span>
                        <span className="block truncate text-[13px] text-muted">{amountText(e)}</span>
                      </span>
                      <span className="shrink-0 text-[14px] tabular">{e.nutrients.kcal !== null ? `${formatNumberDe(e.nutrients.kcal)} kcal` : "– kcal"}</span>
                      {!editing ? <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden /> : null}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <EmptyMeal date={date} slot={slot} label={label} icon={<Icon className="size-6" />} mealName={mealName} onCopied={(n) => setNotice(`${n} Lebensmittel von gestern übernommen.`)} />
          )}
          {notice ? (
            <Notice tone="success" className="mt-3">
              {notice}
            </Notice>
          ) : null}
        </>
      ) : null}

      {/* Untere Leiste */}
      {editing ? (
        <BottomBar>
          <div className="grid grid-cols-3 gap-2">
            <Button variant="danger" disabled={!selected.length} onClick={() => setConfirm(true)}>
              <Trash2 className="size-4" /> Löschen
            </Button>
            <Button variant="secondary" disabled={!selected.length} onClick={() => setCopying(true)}>
              <Copy className="size-4" /> Kopieren
            </Button>
            <Button variant="secondary" disabled={!selected.length} onClick={() => setSaving(true)} className="px-2">
              <Save className="size-4" /> Speichern
            </Button>
          </div>
        </BottomBar>
      ) : (
        <BottomBar>
          <Link href={addHref(date, slot, label)} className="flex h-12 w-full items-center justify-center rounded-xl bg-primary text-[16px] font-semibold text-on-primary">
            {entries.length ? "Weitere Lebensmittel hinzufügen" : "Lebensmittel hinzufügen"}
          </Link>
        </BottomBar>
      )}

      {/* Löschen bestätigen */}
      <Sheet open={confirm} onClose={() => setConfirm(false)} title={selected.length === 1 ? "1 Lebensmittel löschen?" : `${selected.length} Lebensmittel löschen?`}>
        <p className="text-[14px] text-muted">
          {selected.length === 1 ? `„${selected[0]?.name}“` : `${selected.length} Einträge`} ({formatNumberDe(selSum.totals.kcal)} kcal) werden aus {mealName} entfernt.
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={() => setConfirm(false)}>
            Abbrechen
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              remove(selected);
              setConfirm(false);
            }}
          >
            Löschen
          </Button>
        </div>
      </Sheet>

      {/* Kopieren */}
      <CopySheet
        open={copying}
        onClose={() => setCopying(false)}
        from={{ date, slot, label }}
        today={today}
        customLabels={customLabels}
        onCopy={(to, text) => {
          const copies = copyEntries(selected, { date: to.date, slot: to.slot }, uuid, nowIso()).map((e) => ({ ...e, label: to.slot === "custom" ? to.label : null }));
          saveEntries(copies);
          setCopying(false);
          setEditing(false);
          setChecked(new Set());
          setNotice(`${copies.length} Lebensmittel nach ${text} kopiert.`);
        }}
      />

      {/* Als Mahlzeit speichern */}
      <SaveMealSheet
        open={saving}
        onClose={() => setSaving(false)}
        entries={selected}
        defaultName={mealName}
        slot={slot}
        onSaved={(name) => {
          setSaving(false);
          setEditing(false);
          setChecked(new Set());
          setNotice(`„${name}“ gespeichert. Beim Hinzufügen unter „Mahlzeiten“ erneut eintragen.`);
        }}
      />

      <FoodDetailSheet
        state={detail ? { kind: "entry", entry: detail } : null}
        onClose={() => setDetail(null)}
        slots={slots}
        onSaveEntry={(next) => {
          saveEntries([next]);
          setDetail(null);
        }}
        onDeleteEntry={(e) => {
          remove([e]);
          setDetail(null);
        }}
      />

      {undo ? (
        <UndoToast
          text={undo.text}
          onUndo={() => {
            const now = nowIso();
            saveEntries(undo.restore.map((e) => ({ ...e, deletedAt: null, updatedAt: now })));
            setUndo(null);
          }}
          onTimeout={() => setUndo(null)}
        />
      ) : null}
    </div>
  );
}

function EmptyMeal({ date, slot, label, icon, mealName, onCopied }: { date: string; slot: MealSlot; label: string | null; icon: React.ReactNode; mealName: string; onCopied: (n: number) => void }) {
  const [yesterday, setYesterday] = useState<DiaryEntry[] | null>(null);
  useEffect(() => {
    let alive = true;
    getDiaryDay(addDays(date, -1))
      .then((l) => alive && setYesterday((l ?? []).filter((e) => !e.deletedAt && sameMeal(e, slot, label))))
      .catch(() => alive && setYesterday([]));
    return () => {
      alive = false;
    };
  }, [date, slot, label]);
  const kcal = yesterday?.reduce((s, e) => s + (e.nutrients.kcal ?? 0), 0) ?? 0;
  return (
    <div className="mt-6 flex flex-col items-center rounded-card bg-surface px-6 py-8 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-surface-2 text-primary">{icon}</span>
      <p className="mt-3 text-[16px] font-semibold">{mealName} ist noch leer</p>
      <p className="mt-1 text-[14px] text-muted">Füge Lebensmittel über die Suche, Barcode oder gespeicherte Mahlzeiten hinzu.</p>
      {yesterday?.length ? (
        <Button
          variant="secondary"
          className="mt-4"
          onClick={() => {
            saveEntries(copyEntries(yesterday, { date, slot }, uuid, nowIso()).map((e) => ({ ...e, label: slot === "custom" ? label : null })));
            onCopied(yesterday.length);
          }}
        >
          <Copy className="size-4" /> Wie gestern ({yesterday.length} · {formatNumberDe(kcal)} kcal)
        </Button>
      ) : null}
    </div>
  );
}

function CopySheet({
  open,
  onClose,
  from,
  today,
  customLabels,
  onCopy,
}: {
  open: boolean;
  onClose: () => void;
  from: { date: string; slot: MealSlot; label: string | null };
  today: string;
  customLabels: string[];
  onCopy: (to: { date: string; slot: MealSlot; label: string | null }, text: string) => void;
}) {
  // Standard: dieselbe Mahlzeit morgen (bzw. heute, wenn ein vergangener Tag kopiert wird).
  const [date, setDate] = useState(from.date === today ? addDays(today, 1) : today);
  const [target, setTarget] = useState<{ slot: MealSlot; label: string | null }>({ slot: from.slot, label: from.label });
  const [custom, setCustom] = useState("");
  const [calendar, setCalendar] = useState(false);
  const tomorrow = addDays(today, 1);
  const maxDate = addDays(today, 7);
  const slotOpts = [...MEAL_SLOTS.filter((s) => s !== "custom").map((s) => ({ slot: s, label: null as string | null, name: MEAL_LABELS_DE[s] })), ...customLabels.map((l) => ({ slot: "custom" as MealSlot, label: l, name: l }))];
  const isCustomNew = target.slot === "custom" && target.label === null;
  const finalLabel = isCustomNew ? custom.trim() || null : target.label;
  const same = date === from.date && target.slot === from.slot && (target.slot !== "custom" || finalLabel === from.label);
  const invalid = same || (target.slot === "custom" && !finalLabel);
  const name = target.slot === "custom" ? (finalLabel ?? "Eigene Mahlzeit") : MEAL_LABELS_DE[target.slot];
  return (
    <Sheet open={open} onClose={onClose} title="Kopieren nach">
      <p className="text-[13px] font-semibold text-muted">Tag</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {[
          [today, "Heute"],
          [tomorrow, "Morgen"],
        ].map(([d, l]) => (
          <Chip key={d} on={date === d} onClick={() => setDate(d)}>
            {l}
          </Chip>
        ))}
        <Chip on={date !== today && date !== tomorrow} onClick={() => setCalendar(true)}>
          {date !== today && date !== tomorrow ? dayLabel(date, today) : "Anderes Datum …"}
        </Chip>
      </div>
      <CalendarSheet open={calendar} onClose={() => setCalendar(false)} value={date} today={today} maxDate={maxDate} onPick={(d) => setDate(d)} />
      <p className="mt-4 text-[13px] font-semibold text-muted">Mahlzeit</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {slotOpts.map((o) => (
          <Chip key={`${o.slot}|${o.label ?? ""}`} on={target.slot === o.slot && target.label === o.label} onClick={() => setTarget({ slot: o.slot, label: o.label })}>
            {o.name}
          </Chip>
        ))}
        <Chip on={isCustomNew} onClick={() => setTarget({ slot: "custom", label: null })}>
          Eigene …
        </Chip>
      </div>
      {isCustomNew ? (
        <div className="mt-3">
          <Field label="Name der Mahlzeit" htmlFor="copy-custom">
            <Input id="copy-custom" value={custom} onChange={(e) => setCustom(e.target.value)} maxLength={60} placeholder="z. B. Pre-Workout" />
          </Field>
        </div>
      ) : null}
      {same ? <p className="mt-3 text-[13px] text-warning">Ziel ist dieselbe Mahlzeit. Bitte anderen Tag oder andere Mahlzeit wählen.</p> : null}
      <Button className="mt-5 w-full" size="lg" disabled={invalid} onClick={() => onCopy({ date, slot: target.slot, label: finalLabel }, `${dayLabel(date, today)} · ${name}`)}>
        Nach {dayLabel(date, today)} · {name} kopieren
      </Button>
      <p className="mt-2 text-[12px] text-muted">Die Originale bleiben erhalten. Mengen und Nährwerte werden vollständig übernommen.</p>
    </Sheet>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={cn("h-10 rounded-full border px-3.5 text-[14px] font-medium", on ? "border-primary bg-primary-soft text-primary" : "border-border text-text")}>
      {children}
    </button>
  );
}

function SaveMealSheet({ open, onClose, entries, defaultName, slot, onSaved }: { open: boolean; onClose: () => void; entries: DiaryEntry[]; defaultName: string; slot: MealSlot; onSaved: (name: string) => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Als Mahlzeit speichern">
      {open ? <SaveMealForm entries={entries} defaultName={defaultName} slot={slot} onSaved={onSaved} /> : null}
    </Sheet>
  );
}

function SaveMealForm({ entries, defaultName, slot, onSaved }: { entries: DiaryEntry[]; defaultName: string; slot: MealSlot; onSaved: (name: string) => void }) {
  const [name, setName] = useState(defaultName);
  const [items, setItems] = useState(entries);
  const [edit, setEdit] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const own = useMyPortions();
  const sum = sumNutrients(items.map((e) => ({ ...e.nutrients, sugarG: null, saturatedFatG: null, saltG: null })));
  return (
    <form
      className="space-y-3"
      onSubmit={async (ev) => {
        ev.preventDefault();
        if (busy) return;
        setBusy(true);
        setError(null);
        try {
          const res = await saveCollection({ kind: "meal", id: uuid(), name, slot: slot === "custom" ? null : slot, items: items.map(collectionItem) });
          if (res.ok) onSaved(name.trim());
          else setError(res.message);
        } catch {
          setError("Keine Verbindung. Speichern ist nur online möglich.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <Field label="Name" htmlFor="save-meal-name">
        <Input id="save-meal-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required />
      </Field>
      <p className="text-[13px] text-muted tabular">
        {items.length} Bestandteile · {formatNumberDe(sum.totals.kcal)} kcal · K {formatNumberDe(sum.totals.carbsG, 1)} g · E {formatNumberDe(sum.totals.proteinG, 1)} g · F {formatNumberDe(sum.totals.fatG, 1)} g
      </p>
      <ul className="divide-y divide-border rounded-xl bg-surface-2">
        {items.map((e) => {
          const food = foodFromEntry(e);
          return (
            <li key={e.id} className="px-3 py-2">
              <div className="flex items-center gap-2">
                <button type="button" disabled={!food} onClick={() => setEdit(edit === e.id ? null : e.id)} className="min-w-0 flex-1 text-left" aria-label={`${e.name}: Menge ändern`}>
                  <span className="block truncate text-[14px] font-medium">{e.name}</span>
                  <span className="block text-[12px] text-muted">
                    {amountText(e)} · {e.nutrients.kcal !== null ? `${formatNumberDe(e.nutrients.kcal)} kcal` : "kcal unbekannt"}
                  </span>
                </button>
                <button type="button" disabled={items.length <= 1} onClick={() => setItems((l) => l.filter((x) => x.id !== e.id))} aria-label={`${e.name} entfernen`} className="grid size-10 place-items-center text-muted disabled:opacity-30">
                  <Trash2 className="size-4" />
                </button>
              </div>
              {edit === e.id && food ? (
                <div className="mt-2">
                  <AmountEditor
                    unit="g"
                    portions={mergePortions(food, own)}
                    serving={e.quantity && food.portions[0] ? { quantity: e.quantity, portion: food.portions[0] } : { quantity: e.amountG ?? 100, portion: null }}
                    onChange={(s) =>
                      setItems((l) =>
                        l.map((x) => {
                          if (x.id !== e.id) return x;
                          try {
                            return rescaleEntry(x, s.portion ? s.quantity * s.portion.grams : s.quantity, nowIso(), s.portion ? { quantity: s.quantity, label: s.portion.label } : null);
                          } catch {
                            return x;
                          }
                        }),
                      )
                    }
                  />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className="text-[12px] text-muted">Änderungen hier betreffen nur die Vorlage, nicht die heutigen Einträge.</p>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Button type="submit" className="w-full" disabled={busy || !name.trim()}>
        {busy ? "Speichert …" : "Mahlzeit speichern"}
      </Button>
    </form>
  );
}
