"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/choice";
import { Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import type { FoodItem } from "@/lib/domain/nutrition/diary";
import { isEnergyPlausible } from "@/lib/domain/nutrition/nutrients";
import { parseDecimal } from "@/lib/domain/workout/session";
import { createUserFood, updateUserFood } from "@/server/food-actions";
import { formatDecimalDe } from "@/lib/dates";

const FIELDS = [
  ["kcal", "Kalorien (kcal)", true],
  ["proteinG", "Protein (g)", false],
  ["carbsG", "Kohlenhydrate (g)", false],
  ["sugarG", "davon Zucker (g)", false],
  ["fatG", "Fett (g)", false],
  ["fiberG", "Ballaststoffe (g)", false],
  ["saltG", "Salz (g)", false],
] as const;
type Key = (typeof FIELDS)[number][0];

/** Eigenes Lebensmittel mit Werten von der Verpackung (je 100 g/ml). */
export function UserFoodForm({
  barcode: barcodeProp,
  onCreated,
  onCancel,
  editing,
  initialName = "",
}: {
  barcode: string | null;
  onCreated: (f: FoodItem) => void;
  onCancel: () => void;
  /** Vorhandenes eigenes Lebensmittel ändern (statt neu anlegen). */
  editing?: FoodItem | null;
  initialName?: string;
}) {
  const fmt = (v: number | null | undefined) => (v === null || v === undefined ? "" : formatDecimalDe(v, 2));
  const [name, setName] = useState(editing?.name ?? initialName);
  const [brand, setBrand] = useState(editing?.brand ?? "");
  const [barcode, setBarcode] = useState(editing?.barcode ?? barcodeProp ?? "");
  const [basis, setBasis] = useState<"100g" | "100ml">(editing?.basis ?? "100g");
  const p = editing?.per100;
  const [vals, setVals] = useState<Record<Key, string>>({ kcal: fmt(p?.kcal), proteinG: fmt(p?.proteinG), carbsG: fmt(p?.carbsG), sugarG: fmt(p?.sugarG), fatG: fmt(p?.fatG), fiberG: fmt(p?.fiberG), saltG: fmt(p?.saltG) });
  const [portionLabel, setPortionLabel] = useState(editing?.portions[0]?.label ?? "");
  const [portionGrams, setPortionGrams] = useState(fmt(editing?.portions[0]?.grams));
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(confirmed: boolean) {
    setError(null);
    const parsed = Object.fromEntries(FIELDS.map(([k]) => [k, parseDecimal(vals[k])])) as Record<Key, number | null | undefined>;
    if (Object.values(parsed).some((v) => v === undefined)) return setError("Bitte nur Zahlen eingeben (Komma erlaubt).");
    if (parsed.kcal === null) return setError("Bitte die Kalorien angeben.");
    const pg = parseDecimal(portionGrams);
    if (portionLabel.trim() && (!pg || pg <= 0)) return setError("Bitte die Portionsgröße in Gramm angeben.");
    // Plausibilität: deklarierte kcal vs. aus Makros berechnet (Hinweis, kein Verbot).
    const plausible = isEnergyPlausible({ kcal: parsed.kcal ?? null, proteinG: parsed.proteinG ?? null, carbsG: parsed.carbsG ?? null, fatG: parsed.fatG ?? null, fiberG: null, sugarG: null, saturatedFatG: null, saltG: null });
    if (plausible === false && !confirmed) {
      setWarning("Kalorien und Makronährstoffe passen nicht gut zusammen. Bitte die Werte mit der Verpackung vergleichen.");
      return;
    }
    const code = barcode.replace(/\D/g, "") || null;
    setBusy(true);
    try {
      const input = {
        name,
        brand: brand.trim() || null,
        barcode: code,
        basis,
        kcal: parsed.kcal,
        proteinG: parsed.proteinG ?? null,
        carbsG: parsed.carbsG ?? null,
        fatG: parsed.fatG ?? null,
        fiberG: parsed.fiberG ?? null,
        sugarG: parsed.sugarG ?? null,
        saltG: parsed.saltG ?? null,
        portion: portionLabel.trim() && pg ? { label: portionLabel.trim(), grams: pg } : null,
      };
      const res = editing?.id ? await updateUserFood(editing.id, input) : await createUserFood(input);
      if (res.ok) onCreated(res.food);
      else setError(res.message);
    } catch {
      setError("Keine Verbindung. Eigene Lebensmittel können nur online gespeichert werden.");
    } finally {
      setBusy(false);
    }
  }

  const unit = basis === "100ml" ? "ml" : "g";
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void submit(false);
      }}
    >
      <Field label="Name" htmlFor="uf-name">
        <Input id="uf-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={160} />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Marke" htmlFor="uf-brand" optional>
          <Input id="uf-brand" value={brand} onChange={(e) => setBrand(e.target.value)} maxLength={80} />
        </Field>
        <Field label="Barcode" htmlFor="uf-barcode" optional>
          <Input id="uf-barcode" value={barcode} onChange={(e) => setBarcode(e.target.value)} inputMode="numeric" maxLength={14} />
        </Field>
      </div>
      <Segmented
        name="Bezug der Nährwerte"
        value={basis}
        onChange={setBasis}
        options={[
          { value: "100g", label: "je 100 g" },
          { value: "100ml", label: "je 100 ml" },
        ]}
      />
      <div className="grid grid-cols-2 gap-2">
        {FIELDS.map(([k, label]) => (
          <Field key={k} label={label} htmlFor={`uf-${k}`} optional={k !== "kcal"}>
            <Input id={`uf-${k}`} value={vals[k]} onChange={(e) => setVals((v) => ({ ...v, [k]: e.target.value }))} inputMode="decimal" />
          </Field>
        ))}
      </div>
      <div className="grid grid-cols-[1.4fr_1fr] gap-2">
        <Field label="Portion" htmlFor="uf-portion" optional>
          <Input id="uf-portion" value={portionLabel} onChange={(e) => setPortionLabel(e.target.value)} placeholder="z. B. Riegel" maxLength={40} />
        </Field>
        <Field label={`Portion in ${unit}`} htmlFor="uf-portion-g" optional>
          <Input id="uf-portion-g" value={portionGrams} onChange={(e) => setPortionGrams(e.target.value)} inputMode="decimal" />
        </Field>
      </div>
      {warning ? (
        <Notice tone="warning">
          {warning}{" "}
          <button type="button" className="font-medium underline" onClick={() => void submit(true)}>
            Trotzdem speichern
          </button>
        </Notice>
      ) : null}
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <div className="flex gap-2">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Abbrechen
        </Button>
        <Button type="submit" className="flex-1" disabled={busy}>
          {busy ? "Speichert …" : editing ? "Änderungen speichern" : "Lebensmittel speichern"}
        </Button>
      </div>
    </form>
  );
}
