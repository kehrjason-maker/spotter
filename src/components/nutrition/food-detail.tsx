"use client";

import { Pencil, Star } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import { formatDecimalDe, formatNumberDe } from "@/lib/dates";
import { editManualEntry, entryFromFood, unitOf, type DiaryEntry, type FoodItem, type FoodPortion, type MealSlot } from "@/lib/domain/nutrition/diary";
import { foodKey, mergePortions } from "@/lib/domain/nutrition/portions";
import type { Serving } from "@/lib/domain/nutrition/selection";
import { parseDecimal } from "@/lib/domain/workout/session";
import { toggleFavorite, useFavorites } from "@/lib/nutrition/favorites";
import { removeMyPortion, useMyPortions } from "@/lib/nutrition/my-portions";
import { deleteUserFood } from "@/server/food-actions";
import { nv } from "./parts";
import { UserFoodForm } from "./user-food-form";
import { ManualStep, OwnPortionForm } from "./add-food-sheet";

const QUICK = [50, 100, 150, 200, 250];

export function sourceText(f: Pick<FoodItem, "source" | "quality" | "id">): string {
  if (f.source === "user") return "Eigenes Lebensmittel";
  if (f.quality === "incomplete") return "Open Food Facts · unvollständig";
  if (f.source === "open_food_facts") return "Open Food Facts · ungeprüft";
  if (f.source === "spotter_curated") return f.id ? "Herstellerangaben" : "USDA-Grunddaten · geprüft";
  return "";
}

/** Lebensmittel aus einem Tagebucheintrag ableiten (Werte je 100 aus dem Snapshot), z. B. zum Ändern der Menge. */
export function foodFromEntry(e: DiaryEntry): FoodItem | null {
  if (!e.amountG || e.amountG <= 0) return null;
  const f = 100 / e.amountG;
  const per = (v: number | null) => (v === null ? null : Math.round(v * f * 100) / 100);
  const portionLabel = e.portionLabel?.replace(/ \(geschätzt\)$/, "") ?? null;
  return {
    id: e.foodId,
    name: e.name,
    brand: null,
    barcode: null,
    basis: "100g",
    per100: { kcal: per(e.nutrients.kcal), proteinG: per(e.nutrients.proteinG), carbsG: per(e.nutrients.carbsG), fatG: per(e.nutrients.fatG), fiberG: per(e.nutrients.fiberG), sugarG: null, saturatedFatG: null, saltG: null },
    portions: e.quantity && portionLabel ? [{ label: portionLabel, grams: Math.round((e.amountG / e.quantity) * 10) / 10, estimated: Boolean(e.portionLabel?.endsWith("(geschätzt)")) }] : [],
    source: "spotter_curated",
    quality: "verified",
  };
}

/** Mengen-Eingabe: Zahl + Einheit (g/ml oder vorhandene Portionen), Schnellauswahl in g/ml. */
export function AmountEditor({
  unit,
  portions,
  serving,
  onChange,
  food,
}: {
  unit: "g" | "ml";
  portions: (FoodPortion & { ownId?: string })[];
  serving: Serving;
  onChange: (s: Serving) => void;
  /** Mit Lebensmittel: eigene Portionen anlegen und entfernen. */
  food?: FoodItem | null;
}) {
  const idx = serving.portion ? portions.findIndex((p) => p.label === serving.portion!.label) : -1;
  const [raw, setRaw] = useState(formatDecimalDe(serving.quantity, 1));
  const [adding, setAdding] = useState(false);
  const current = idx >= 0 ? portions[idx] : null;
  const set = (text: string, portion: FoodPortion | null) => {
    setRaw(text);
    const q = parseDecimal(text);
    if (q && q > 0) onChange({ quantity: q, portion });
  };
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-[1fr_1.5fr] gap-2">
        <Field label="Menge" htmlFor="fd-qty">
          <Input id="fd-qty" value={raw} onChange={(e) => set(e.target.value, serving.portion)} inputMode="decimal" onFocus={(e) => e.target.select()} enterKeyHint="done" />
        </Field>
        <Field label="Einheit" htmlFor="fd-unit">
          <Select
            id="fd-unit"
            value={idx}
            onChange={(e) => {
              const i = Number(e.target.value);
              set(i >= 0 ? "1" : "100", i >= 0 ? portions[i] : null);
            }}
          >
            <option value={-1}>{unit === "ml" ? "Milliliter (ml)" : "Gramm (g)"}</option>
            {portions.map((p, i) => (
              <option key={`${p.label}-${i}`} value={i}>
                {p.label} ({formatDecimalDe(p.grams, 1)} {unit}){p.estimated ? ", geschätzt" : ""}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Schnellauswahl">
        {QUICK.map((g) => {
          const active = !serving.portion && serving.quantity === g;
          return (
            <button key={g} type="button" onClick={() => set(String(g), null)} aria-pressed={active} className={cn("h-9 shrink-0 rounded-full px-3 text-[13px] font-medium tabular", active ? "bg-text text-bg" : "bg-surface-2 text-muted")}>
              {g} {unit}
            </button>
          );
        })}
      </div>
      {food ? (
        adding ? (
          <OwnPortionForm
            food={food}
            unit={unit}
            onCancel={() => setAdding(false)}
            onSaved={(label, p) => {
              setAdding(false);
              set("1", { label, grams: p.grams, estimated: false });
            }}
          />
        ) : (
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[14px]">
            <button type="button" className="min-h-9 font-medium text-primary" onClick={() => setAdding(true)}>
              Eigene Portion anlegen
            </button>
            {current?.ownId ? (
              <button
                type="button"
                className="min-h-9 text-muted underline-offset-2 hover:underline"
                onClick={async () => {
                  const id = current.ownId!;
                  set("100", null);
                  await removeMyPortion(id);
                }}
              >
                „{current.label}“ entfernen
              </button>
            ) : null}
          </div>
        )
      ) : null}
      {parseDecimal(raw) === undefined || (parseDecimal(raw) ?? 0) <= 0 ? <p className="text-sm text-danger">Bitte eine Menge größer als 0 eingeben.</p> : null}
    </div>
  );
}

function NutrientTable({ food, amount }: { food: FoodItem; amount: DiaryEntry | null }) {
  const unit = unitOf(food);
  const rows: [string, number | null, number | null | undefined, number, string][] = [
    ["Kalorien", food.per100.kcal, amount?.nutrients.kcal, 0, "kcal"],
    ["Kohlenhydrate", food.per100.carbsG, amount?.nutrients.carbsG, 1, "g"],
    ["Eiweiß", food.per100.proteinG, amount?.nutrients.proteinG, 1, "g"],
    ["Fett", food.per100.fatG, amount?.nutrients.fatG, 1, "g"],
    ["Ballaststoffe", food.per100.fiberG, amount?.nutrients.fiberG, 1, "g"],
  ];
  const extra: [string, number | null, number][] = [
    ["davon Zucker", food.per100.sugarG, 1],
    ["gesättigte Fettsäuren", food.per100.saturatedFatG, 1],
    ["Salz", food.per100.saltG, 2],
  ];
  return (
    <table className="w-full text-sm tabular">
      <thead>
        <tr className="text-[12px] text-muted">
          <th className="py-1 text-left font-normal">Nährwert</th>
          <th className="py-1 text-right font-normal">je 100 {unit}</th>
          <th className="py-1 text-right font-normal">{amount?.amountG ? `${formatDecimalDe(amount.amountG, 1)} ${unit}` : "Menge"}</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        {rows.map(([label, per, amt, d, u]) => (
          <tr key={label}>
            <td className="py-2">{label}</td>
            <td className="py-2 text-right text-muted">{nv(per, d, u)}</td>
            <td className="py-2 text-right font-semibold">{amount ? nv(amt ?? null, d, u) : "–"}</td>
          </tr>
        ))}
        {extra
          .filter(([, v]) => v !== null)
          .map(([label, per, d]) => (
            <tr key={label}>
              <td className="py-2 text-muted">{label}</td>
              <td className="py-2 text-right text-muted">{nv(per, d)}</td>
              <td className="py-2 text-right text-muted">{amount?.amountG && per !== null ? nv(Math.round(per * (amount.amountG / 100) * 100) / 100, d) : "–"}</td>
            </tr>
          ))}
      </tbody>
    </table>
  );
}

function FavoriteButton({ food }: { food: FoodItem }) {
  const favs = useFavorites();
  const key = foodKey(food);
  const on = favs.some((f) => f.key === key);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        aria-pressed={on}
        aria-label={on ? "Aus Favoriten entfernen" : "Zu Favoriten hinzufügen"}
        onClick={async () => setError(await toggleFavorite(key, food, !on))}
        className={cn("grid size-11 shrink-0 place-items-center rounded-full hover:bg-surface-2", on ? "text-primary" : "text-muted")}
      >
        <Star className={cn("size-5", on && "fill-current")} />
      </button>
      {error ? <span className="sr-only" role="alert">{error}</span> : null}
    </>
  );
}

export type DetailState =
  | { kind: "food"; food: FoodItem; serving: Serving; selected: boolean }
  | { kind: "entry"; entry: DiaryEntry };

/**
 * Lebensmitteldetail als Blatt: Nährwerte je 100 und für die Menge, Menge/Einheit ändern,
 * Favorit, eigenes Lebensmittel bearbeiten/löschen. Für bereits eingetragene Einträge zusätzlich
 * Mahlzeit ändern und löschen (derselbe Eintrag, kein neuer).
 */
export function FoodDetailSheet({
  state,
  onClose,
  onPick,
  onSaveEntry,
  onDeleteEntry,
  onFoodChanged,
  slots,
}: {
  state: DetailState | null;
  onClose: () => void;
  /** Lebensmittel mit Menge in die Auswahl übernehmen. */
  onPick?: (food: FoodItem, serving: Serving) => void;
  onSaveEntry?: (next: DiaryEntry) => void;
  onDeleteEntry?: (e: DiaryEntry) => void;
  /** Eigenes Lebensmittel geändert/gelöscht (null). */
  onFoodChanged?: (food: FoodItem | null, id: string) => void;
  slots?: { slot: MealSlot; label: string | null; name: string }[];
}) {
  const title = state?.kind === "entry" ? state.entry.name : (state?.food.name ?? "");
  return (
    <Sheet open={state !== null} onClose={onClose} title={title}>
      {state ? <DetailBody key={state.kind === "entry" ? state.entry.id : foodKey(state.food)} state={state} onClose={onClose} onPick={onPick} onSaveEntry={onSaveEntry} onDeleteEntry={onDeleteEntry} onFoodChanged={onFoodChanged} slots={slots} /> : null}
    </Sheet>
  );
}

function DetailBody({
  state,
  onClose,
  onPick,
  onSaveEntry,
  onDeleteEntry,
  onFoodChanged,
  slots,
}: {
  state: DetailState;
  onClose: () => void;
  onPick?: (food: FoodItem, serving: Serving) => void;
  onSaveEntry?: (next: DiaryEntry) => void;
  onDeleteEntry?: (e: DiaryEntry) => void;
  onFoodChanged?: (food: FoodItem | null, id: string) => void;
  slots?: { slot: MealSlot; label: string | null; name: string }[];
}) {
  const entry = state.kind === "entry" ? state.entry : null;
  const [food, setFood] = useState<FoodItem | null>(() => (state.kind === "food" ? state.food : foodFromEntry(state.entry)));
  const own = useMyPortions();
  const portions = useMemo(() => (food ? mergePortions(food, own) : []), [food, own]);
  const [serving, setServing] = useState<Serving>(() => {
    if (state.kind === "food") return state.serving;
    const p = food?.portions[0];
    return state.entry.quantity && p ? { quantity: state.entry.quantity, portion: p } : { quantity: state.entry.amountG ?? 100, portion: null };
  });
  const [slotKey, setSlotKey] = useState(entry ? `${entry.slot}|${entry.label ?? ""}` : "");
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<"entry" | "food" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const preview = useMemo(() => {
    if (!food) return null;
    try {
      return entryFromFood(food, serving, { id: entry?.id ?? "preview", date: entry?.date ?? "2000-01-01", slot: entry?.slot ?? "snack", label: entry?.label ?? null, now: new Date().toISOString() });
    } catch {
      return null;
    }
  }, [food, serving, entry]);

  if (editing && food?.source === "user" && food.id)
    return (
      <div className="pb-2">
        <UserFoodForm
          barcode={food.barcode}
          editing={food}
          onCancel={() => setEditing(false)}
          onCreated={(f) => {
            setFood(f);
            setEditing(false);
            onFoodChanged?.(f, f.id!);
          }}
        />
        <p className="mt-3 text-[12px] text-muted">Bereits eingetragene Mahlzeiten behalten ihre Werte.</p>
      </div>
    );

  const realFood = state.kind === "food" ? food : null;
  const unit = food ? unitOf(food) : "g";
  return (
    <div className="space-y-4 pb-2">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          {food?.brand ? <p className="text-sm text-muted">{food.brand}</p> : null}
          <p className="text-[13px] text-muted">{realFood ? sourceText(realFood) : entry?.foodId ? "Eingetragen · Werte wie beim Eintragen" : "Eingetragen"}</p>
        </div>
        {realFood?.source === "user" && realFood.id ? (
          <button type="button" onClick={() => setEditing(true)} aria-label="Eigenes Lebensmittel bearbeiten" className="grid size-11 place-items-center rounded-full text-muted hover:bg-surface-2">
            <Pencil className="size-5" />
          </button>
        ) : null}
        {realFood ? <FavoriteButton food={realFood} /> : null}
      </div>

      {food ? (
        <>
          <dl className="grid grid-cols-4 gap-2 rounded-xl bg-surface-2 p-3 text-center">
            {(
              [
                ["kcal", preview?.nutrients.kcal, 0, ""],
                ["Kohlenh.", preview?.nutrients.carbsG, 1, "g"],
                ["Eiweiß", preview?.nutrients.proteinG, 1, "g"],
                ["Fett", preview?.nutrients.fatG, 1, "g"],
              ] as const
            ).map(([l, v, d, u]) => (
              <div key={l}>
                <dt className="text-[11px] text-muted">{l}</dt>
                <dd className="text-[17px] font-semibold tabular">{v === null || v === undefined ? "–" : `${formatNumberDe(v, d)}${u ? ` ${u}` : ""}`}</dd>
              </div>
            ))}
          </dl>
          <AmountEditor unit={unit} portions={portions} serving={serving} onChange={setServing} food={realFood} />
          {preview?.amountG && serving.portion ? <p className="-mt-2 text-[13px] text-muted tabular">Entspricht {formatDecimalDe(preview.amountG, 1)} {unit}.</p> : null}
          <NutrientTable food={food} amount={preview} />
        </>
      ) : null}

      {entry && slots?.length ? (
        <Field label="Mahlzeit" htmlFor="fd-slot">
          <Select id="fd-slot" value={slotKey} onChange={(e) => setSlotKey(e.target.value)}>
            {slots.map((s) => (
              <option key={`${s.slot}|${s.label ?? ""}`} value={`${s.slot}|${s.label ?? ""}`}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}

      {entry && !food ? (
        <ManualStep
          initial={{ name: entry.name, kcal: entry.nutrients.kcal, proteinG: entry.nutrients.proteinG, carbsG: entry.nutrients.carbsG, fatG: entry.nutrients.fatG }}
          submitLabel="Änderungen speichern"
          onAdd={(v) => {
            const [slot, label] = slotKey.split("|") as [MealSlot, string];
            let next = editManualEntry(entry, v, new Date().toISOString());
            if (slot !== entry.slot || (label || null) !== entry.label) next = { ...next, slot, label: slot === "custom" ? label || null : null };
            onSaveEntry?.(next);
            onClose();
          }}
        />
      ) : null}

      {error ? <Notice tone="danger">{error}</Notice> : null}

      {confirmDelete ? (
        <div className="space-y-2 rounded-xl border border-danger/40 p-3" role="alertdialog" aria-label="Löschen bestätigen">
          <p className="text-sm">{confirmDelete === "entry" ? "Eintrag aus der Mahlzeit löschen?" : "Eigenes Lebensmittel löschen? Eingetragene Mahlzeiten behalten ihre Werte."}</p>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" className="flex-1" onClick={() => setConfirmDelete(null)}>
              Abbrechen
            </Button>
            <Button
              type="button"
              variant="danger"
              className="flex-1"
              onClick={async () => {
                if (confirmDelete === "entry" && entry) {
                  onDeleteEntry?.(entry);
                  return onClose();
                }
                if (food?.id) {
                  const res = await deleteUserFood(food.id).catch(() => ({ ok: false as const, message: "Keine Verbindung." }));
                  if (!res.ok) return setError(res.message);
                  onFoodChanged?.(null, food.id);
                  onClose();
                }
              }}
            >
              Löschen
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          {entry && onDeleteEntry ? (
            <Button type="button" variant="danger" onClick={() => setConfirmDelete("entry")}>
              Löschen
            </Button>
          ) : null}
          {entry && food ? (
            <Button
              type="button"
              className="flex-1"
              onClick={() => {
                let next: DiaryEntry = entry;
                if (preview && entry.amountG && Math.abs((preview.amountG ?? 0) - entry.amountG) > 0.01) next = { ...preview, foodId: entry.foodId, name: entry.name };
                else if (preview && (preview.quantity !== entry.quantity || preview.portionLabel !== entry.portionLabel)) next = { ...entry, quantity: preview.quantity, portionLabel: preview.portionLabel };
                const [slot, label] = slotKey.split("|") as [MealSlot, string];
                if (slot !== entry.slot || (label || null) !== entry.label) next = { ...next, slot, label: slot === "custom" ? label || null : null };
                if (next !== entry) onSaveEntry?.({ ...next, id: entry.id, date: entry.date, updatedAt: new Date().toISOString(), deletedAt: null });
                onClose();
              }}
            >
              Änderungen speichern
            </Button>
          ) : realFood && onPick ? (
            <Button
              type="button"
              className="flex-1"
              disabled={!preview}
              onClick={() => {
                onPick(realFood, serving);
                onClose();
              }}
            >
              {state.kind === "food" && state.selected ? "Menge übernehmen" : "Hinzufügen"}
            </Button>
          ) : null}
        </div>
      )}
      {!entry && !confirmDelete && realFood?.source === "user" && realFood.id ? (
        <button type="button" onClick={() => setConfirmDelete("food")} className="flex min-h-11 w-full items-center justify-center text-[14px] font-medium text-danger">
          Eigenes Lebensmittel löschen
        </button>
      ) : null}
    </div>
  );
}
