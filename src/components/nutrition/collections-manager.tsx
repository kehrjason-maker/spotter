"use client";

import { Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, SectionTitle } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { formatDecimalDe, formatNumberDe } from "@/lib/dates";
import { collectionTotals, itemFromEntry, validateCollection, type CollectionItem, type Recipe, type SavedMeal } from "@/lib/domain/nutrition/collections";
import { parseDecimal } from "@/lib/domain/workout/session";
import { deleteCollection, listCollections, saveCollection } from "@/server/collection-actions";
import { AddFoodSheet, amountText } from "./add-food-sheet";

type Editing = { kind: "recipe"; value: Recipe; isNew: boolean } | { kind: "meal"; value: SavedMeal } | null;

/** Rezepte und gespeicherte Mahlzeiten anlegen, bearbeiten und löschen. */
export function CollectionsManager() {
  const [data, setData] = useState<{ meals: SavedMeal[]; recipes: Recipe[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await listCollections();
      if (res.ok) {
        setData({ meals: res.meals, recipes: res.recipes });
        setError(null);
      } else setError(res.message);
    } catch {
      setError("Keine Verbindung. Rezepte und Mahlzeiten brauchen Internet.");
    }
  }, []);
  useEffect(() => {
    // Erstes Laden beim Öffnen der Seite.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  if (editing?.kind === "recipe")
    return (
      <RecipeEditor
        initial={editing.value}
        onCancel={() => setEditing(null)}
        onSaved={(name) => {
          setEditing(null);
          setNotice(`„${name}“ gespeichert.`);
          void load();
        }}
      />
    );
  if (editing?.kind === "meal")
    return (
      <MealEditor
        initial={editing.value}
        onCancel={() => setEditing(null)}
        onSaved={(name) => {
          setEditing(null);
          setNotice(`„${name}“ gespeichert.`);
          void load();
        }}
      />
    );

  return (
    <div className="space-y-4">
      {notice ? <Notice tone="success">{notice}</Notice> : null}
      {error ? <Notice tone="warning">{error}</Notice> : null}
      <Card>
        <SectionTitle
          action={
            <Button
              size="sm"
              onClick={() => {
                setNotice(null);
                setEditing({ kind: "recipe", isNew: true, value: { id: crypto.randomUUID(), name: "", servings: 1, instructions: null, items: [] } });
              }}
            >
              <Plus className="h-4 w-4" /> Neues Rezept
            </Button>
          }
        >
          Rezepte
        </SectionTitle>
        {!data ? (
          <p className="text-sm text-muted">{error ? "–" : "Lädt …"}</p>
        ) : data.recipes.length ? (
          <ul className="divide-y divide-border">
            {data.recipes.map((r) => {
              const t = collectionTotals(r.items);
              return (
                <Row
                  key={r.id}
                  title={r.name}
                  subtitle={`${formatDecimalDe(r.servings)} Portionen · ${r.items.length} Zutaten${t.nutrients.kcal !== null ? ` · ${formatNumberDe(t.nutrients.kcal / r.servings)} kcal je Portion` : " · kcal unbekannt"}`}
                  onEdit={() => {
                    setNotice(null);
                    setEditing({ kind: "recipe", isNew: false, value: r });
                  }}
                  onDelete={async () => {
                    const res = await deleteCollection("recipe", r.id).catch(() => ({ ok: false }));
                    if (res.ok) await load();
                    else setError("Löschen fehlgeschlagen.");
                  }}
                />
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted">Noch keine Rezepte. Ein Rezept fasst Zutaten zusammen; eingetragen wird es dann portionsweise.</p>
        )}
      </Card>

      <Card>
        <SectionTitle>Gespeicherte Mahlzeiten</SectionTitle>
        {!data ? (
          <p className="text-sm text-muted">{error ? "–" : "Lädt …"}</p>
        ) : data.meals.length ? (
          <ul className="divide-y divide-border">
            {data.meals.map((m) => {
              const t = collectionTotals(m.items);
              return (
                <Row
                  key={m.id}
                  title={m.name}
                  subtitle={`${m.items.length} Bestandteile${t.nutrients.kcal !== null ? ` · ${formatNumberDe(t.nutrients.kcal)} kcal` : ""}`}
                  onEdit={() => {
                    setNotice(null);
                    setEditing({ kind: "meal", value: m });
                  }}
                  onDelete={async () => {
                    const res = await deleteCollection("meal", m.id).catch(() => ({ ok: false }));
                    if (res.ok) await load();
                    else setError("Löschen fehlgeschlagen.");
                  }}
                />
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted">Noch keine. Im Tagebuch speicherst du eine Mahlzeit über „Speichern“ unter der jeweiligen Mahlzeit.</p>
        )}
      </Card>
      <p className="text-[12px] text-muted">Löschen entfernt nur die Vorlage. Bereits eingetragene Mahlzeiten im Tagebuch bleiben unverändert.</p>
    </div>
  );
}

function Row({ title, subtitle, onEdit, onDelete }: { title: string; subtitle: string; onEdit: () => void; onDelete: () => Promise<void> }) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <li className="flex items-center gap-2 py-2.5">
      <button type="button" onClick={onEdit} className="min-w-0 flex-1 text-left" aria-label={`${title} bearbeiten`}>
        <span className="block truncate text-[15px] font-medium">{title}</span>
        <span className="block truncate text-[13px] text-muted">{subtitle}</span>
      </button>
      {confirm ? (
        <>
          <Button size="sm" variant="ghost" onClick={() => setConfirm(false)} disabled={busy}>
            Abbrechen
          </Button>
          <Button
            size="sm"
            variant="danger"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await onDelete();
              setBusy(false);
              setConfirm(false);
            }}
          >
            Löschen
          </Button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => setConfirm(true)}
          aria-label={`${title} löschen`}
          className="grid h-10 w-10 place-items-center rounded-full text-muted hover:bg-surface-2"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      )}
    </li>
  );
}

function ItemList({ items, onRemove }: { items: CollectionItem[]; onRemove: (index: number) => void }) {
  return (
    <ul className="divide-y divide-border">
      {items.map((i, idx) => (
        <li key={`${i.name}-${idx}`} className="flex items-center gap-2 py-2">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px]">{i.name}</span>
            <span className="block text-[13px] text-muted tabular">{amountText(i)}</span>
          </span>
          <span className="shrink-0 text-sm tabular">{i.nutrients.kcal !== null ? `${formatNumberDe(i.nutrients.kcal)} kcal` : "– kcal"}</span>
          <button
            type="button"
            onClick={() => onRemove(idx)}
            aria-label={`${i.name} entfernen`}
            className="grid h-10 w-10 place-items-center rounded-full text-muted hover:bg-surface-2"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </li>
      ))}
    </ul>
  );
}

function Totals({ items, divisor = 1, label }: { items: CollectionItem[]; divisor?: number; label: string }) {
  const t = collectionTotals(items);
  const v = (x: number | null, d: number, u: string) => (x === null ? "–" : `${formatNumberDe(x / divisor, d)}${u}`);
  return (
    <div>
      <p className="mb-1 text-[13px] text-muted">{label}</p>
      <dl className="grid grid-cols-4 gap-2 rounded-xl bg-surface-2 p-3 text-center text-sm">
        <div>
          <dt className="text-xs text-muted">kcal</dt>
          <dd className="font-semibold tabular">{v(t.nutrients.kcal, 0, "")}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Protein</dt>
          <dd className="font-semibold tabular">{v(t.nutrients.proteinG, 1, " g")}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Kohlenh.</dt>
          <dd className="font-semibold tabular">{v(t.nutrients.carbsG, 1, " g")}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Fett</dt>
          <dd className="font-semibold tabular">{v(t.nutrients.fatG, 1, " g")}</dd>
        </div>
      </dl>
      {t.missingKcal ? (
        <p className="mt-1 text-[13px] text-warning">{t.missingKcal} Bestandteile ohne Kalorienangabe – die Summe ist deshalb unbekannt.</p>
      ) : null}
    </div>
  );
}

function RecipeEditor({ initial, onCancel, onSaved }: { initial: Recipe; onCancel: () => void; onSaved: (name: string) => void }) {
  const [name, setName] = useState(initial.name);
  const [servingsRaw, setServingsRaw] = useState(formatDecimalDe(initial.servings));
  const [instructions, setInstructions] = useState(initial.instructions ?? "");
  const [items, setItems] = useState<CollectionItem[]>(initial.items);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const servings = parseDecimal(servingsRaw);

  return (
    <>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const s = servings ?? NaN;
          const problem = validateCollection(name, items, s);
          if (problem) return setError(problem);
          setBusy(true);
          setError(null);
          try {
            const res = await saveCollection({
              kind: "recipe",
              id: initial.id,
              name: name.trim(),
              servings: s,
              instructions: instructions.trim() || null,
              items,
            });
            if (res.ok) onSaved(name.trim());
            else setError(res.message);
          } catch {
            setError("Keine Verbindung. Speichern ist nur online möglich.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <h2 className="text-xl font-semibold">{initial.name ? "Rezept bearbeiten" : "Neues Rezept"}</h2>
        <div className="grid grid-cols-[1fr_7rem] gap-2">
          <Field label="Name" htmlFor="recipe-name">
            <Input id="recipe-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="z. B. Chili con Carne" />
          </Field>
          <Field label="Portionen" htmlFor="recipe-servings">
            <Input id="recipe-servings" value={servingsRaw} onChange={(e) => setServingsRaw(e.target.value)} inputMode="decimal" />
          </Field>
        </div>
        <Card className="p-3">
          <SectionTitle
            action={
              <Button type="button" size="sm" variant="secondary" onClick={() => setAdding(true)} disabled={items.length >= 40}>
                <Plus className="h-4 w-4" /> Zutat
              </Button>
            }
          >
            Zutaten
          </SectionTitle>
          {items.length ? (
            <ItemList items={items} onRemove={(i) => setItems((list) => list.filter((_, x) => x !== i))} />
          ) : (
            <p className="text-sm text-muted">Noch keine Zutaten.</p>
          )}
        </Card>
        {items.length ? (
          <div className="space-y-3">
            {servings && servings > 0 && servings !== 1 ? <Totals items={items} divisor={servings} label="Je Portion" /> : null}
            <Totals items={items} label="Ganzes Rezept" />
          </div>
        ) : null}
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium">Zubereitung (optional)</span>
          <textarea
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            rows={3}
            maxLength={4000}
            className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-[16px] focus:border-primary focus:outline-none"
          />
        </label>
        <p className="text-[12px] text-muted">
          Beim Eintragen werden die Werte als Snapshot gespeichert. Spätere Änderungen am Rezept ändern frühere Tagebucheinträge nicht.
        </p>
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <div className="flex gap-2">
          <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>
            Abbrechen
          </Button>
          <Button type="submit" className="flex-1" disabled={busy}>
            {busy ? "Wird gespeichert …" : "Rezept speichern"}
          </Button>
        </div>
      </form>
      <AddFoodSheet
        open={adding}
        onClose={() => setAdding(false)}
        date="2000-01-01"
        slot="snack"
        label={null}
        slotName="Rezept"
        recent={[]}
        onCollect={(entries) => setItems((list) => [...list, ...entries.map(itemFromEntry)].slice(0, 40))}
      />
    </>
  );
}

function MealEditor({ initial, onCancel, onSaved }: { initial: SavedMeal; onCancel: () => void; onSaved: (name: string) => void }) {
  const [name, setName] = useState(initial.name);
  const [items, setItems] = useState<CollectionItem[]>(initial.items);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const problem = validateCollection(name, items);
          if (problem) return setError(problem);
          setBusy(true);
          setError(null);
          try {
            const res = await saveCollection({ kind: "meal", id: initial.id, name: name.trim(), slot: initial.slot, items });
            if (res.ok) onSaved(name.trim());
            else setError(res.message);
          } catch {
            setError("Keine Verbindung. Speichern ist nur online möglich.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <h2 className="text-xl font-semibold">Mahlzeit bearbeiten</h2>
        <Field label="Name" htmlFor="meal-edit-name">
          <Input id="meal-edit-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        </Field>
        <Card className="p-3">
          <SectionTitle
            action={
              <Button type="button" size="sm" variant="secondary" onClick={() => setAdding(true)} disabled={items.length >= 40}>
                <Plus className="h-4 w-4" /> Hinzufügen
              </Button>
            }
          >
            Bestandteile
          </SectionTitle>
          {items.length ? (
            <ItemList items={items} onRemove={(i) => setItems((list) => list.filter((_, x) => x !== i))} />
          ) : (
            <p className="text-sm text-muted">Keine Bestandteile.</p>
          )}
        </Card>
        {items.length ? <Totals items={items} label="Summe" /> : null}
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <div className="flex gap-2">
          <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>
            Abbrechen
          </Button>
          <Button type="submit" className="flex-1" disabled={busy}>
            {busy ? "Wird gespeichert …" : "Speichern"}
          </Button>
        </div>
      </form>
      <AddFoodSheet
        open={adding}
        onClose={() => setAdding(false)}
        date="2000-01-01"
        slot="snack"
        label={null}
        slotName={name || "Mahlzeit"}
        recent={[]}
        onCollect={(entries) => setItems((list) => [...list, ...entries.map(itemFromEntry)].slice(0, 40))}
      />
    </>
  );
}
