"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { formatDecimalDe, formatNumberDe } from "@/lib/dates";
import { collectionTotals, entriesFromMeal, recipeEntry, type Recipe, type SavedMeal } from "@/lib/domain/nutrition/collections";
import type { DiaryEntry, MealSlot } from "@/lib/domain/nutrition/diary";
import { parseDecimal } from "@/lib/domain/workout/session";
import { listCollections } from "@/server/collection-actions";

type State = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; meals: SavedMeal[]; recipes: Recipe[] };

/** Gespeicherte Mahlzeiten und Rezepte eintragen. Laden braucht Verbindung, Eintragen funktioniert danach auch offline. */
export function SavedStep({ meta, onAdd }: { meta: { date: string; slot: MealSlot; label: string | null }; onAdd: (entries: DiaryEntry[]) => void }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [recipe, setRecipe] = useState<Recipe | null>(null);

  useEffect(() => {
    let alive = true;
    listCollections()
      .then((res) => alive && setState(res.ok ? { kind: "ready", meals: res.meals, recipes: res.recipes } : { kind: "error", message: res.message }))
      .catch(() => alive && setState({ kind: "error", message: "Keine Verbindung. Gespeicherte Mahlzeiten und Rezepte brauchen Internet." }));
    return () => {
      alive = false;
    };
  }, []);

  if (recipe) return <RecipePortions recipe={recipe} meta={meta} onBack={() => setRecipe(null)} onAdd={onAdd} />;
  if (state.kind === "loading") return <p className="py-6 text-center text-sm text-muted">Lädt …</p>;
  if (state.kind === "error") return <Notice tone="warning">{state.message}</Notice>;

  const now = () => new Date().toISOString();
  return (
    <div className="space-y-4">
      {!state.meals.length && !state.recipes.length ? (
        <p className="text-sm text-muted">
          Noch nichts gespeichert. Im Tagebuch kannst du eine Mahlzeit mit „Speichern“ als Vorlage sichern; Rezepte legst du unter „Rezepte und Mahlzeiten“ an.
        </p>
      ) : null}
      {state.meals.length ? (
        <div>
          <p className="mb-1 text-[13px] font-semibold uppercase tracking-wide text-muted">Mahlzeiten</p>
          <ul className="divide-y divide-border">
            {state.meals.map((m) => {
              const t = collectionTotals(m.items);
              return (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => onAdd(entriesFromMeal(m, { ...meta, now: now(), id: () => crypto.randomUUID() }))}
                    className="flex w-full items-baseline gap-3 px-1 py-2.5 text-left hover:bg-surface-2"
                    aria-label={`${m.name} eintragen`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-medium">{m.name}</span>
                      <span className="block truncate text-[13px] text-muted">{m.items.map((i) => i.name).join(", ")}</span>
                    </span>
                    <span className="shrink-0 text-sm text-muted tabular">{t.nutrients.kcal !== null ? `${formatNumberDe(t.nutrients.kcal)} kcal` : "– kcal"}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="mt-1 text-[12px] text-muted">Antippen trägt alle Bestandteile einzeln ein; du kannst sie danach anpassen.</p>
        </div>
      ) : null}
      {state.recipes.length ? (
        <div>
          <p className="mb-1 text-[13px] font-semibold uppercase tracking-wide text-muted">Rezepte</p>
          <ul className="divide-y divide-border">
            {state.recipes.map((r) => {
              const t = collectionTotals(r.items);
              return (
                <li key={r.id}>
                  <button type="button" onClick={() => setRecipe(r)} className="flex w-full items-baseline gap-3 px-1 py-2.5 text-left hover:bg-surface-2">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-medium">{r.name}</span>
                      <span className="block text-[13px] text-muted">{formatDecimalDe(r.servings)} Portionen</span>
                    </span>
                    <span className="shrink-0 text-sm text-muted tabular">
                      {t.nutrients.kcal !== null ? `${formatNumberDe(t.nutrients.kcal / r.servings)} kcal/Portion` : "– kcal"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      <Link href="/nutrition/recipes" className="block text-center text-sm font-medium text-primary">
        Rezepte und Mahlzeiten verwalten
      </Link>
    </div>
  );
}

function RecipePortions({
  recipe,
  meta,
  onBack,
  onAdd,
}: {
  recipe: Recipe;
  meta: { date: string; slot: MealSlot; label: string | null };
  onBack: () => void;
  onAdd: (entries: DiaryEntry[]) => void;
}) {
  const [raw, setRaw] = useState("1");
  const portions = parseDecimal(raw);
  let preview: DiaryEntry | null = null;
  let error: string | null = null;
  if (portions && portions > 0) {
    try {
      preview = recipeEntry(recipe, portions, { ...meta, id: "preview", now: new Date().toISOString() });
    } catch (e) {
      error = (e as Error).message;
    }
  } else error = "Bitte eine Portionenzahl größer als 0 eingeben.";
  const n = preview?.nutrients;
  const v = (x: number | null | undefined, d = 1, u = " g") => (x === null || x === undefined ? "–" : `${formatNumberDe(x, d)}${u}`);
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (portions && portions > 0) onAdd([recipeEntry(recipe, portions, { ...meta, id: crypto.randomUUID(), now: new Date().toISOString() })]);
      }}
    >
      <div>
        <p className="text-[17px] font-semibold">{recipe.name}</p>
        <p className="text-sm text-muted">Rezept für {formatDecimalDe(recipe.servings)} Portionen</p>
      </div>
      <Field label="Portionen" htmlFor="recipe-portions">
        <Input id="recipe-portions" value={raw} onChange={(e) => setRaw(e.target.value)} inputMode="decimal" autoFocus onFocus={(e) => e.target.select()} />
      </Field>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <dl className="grid grid-cols-4 gap-2 rounded-xl bg-surface-2 p-3 text-center text-sm">
        <div>
          <dt className="text-xs text-muted">kcal</dt>
          <dd className="font-semibold tabular">{v(n?.kcal, 0, "")}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Protein</dt>
          <dd className="font-semibold tabular">{v(n?.proteinG)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Kohlenh.</dt>
          <dd className="font-semibold tabular">{v(n?.carbsG)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Fett</dt>
          <dd className="font-semibold tabular">{v(n?.fatG)}</dd>
        </div>
      </dl>
      {collectionTotals(recipe.items).missingKcal ? (
        <p className="-mt-2 text-[13px] text-warning">Mindestens eine Zutat hat keine Kalorienangabe – der Wert ist deshalb unbekannt.</p>
      ) : null}
      <div className="flex gap-2">
        <Button type="button" variant="secondary" onClick={onBack}>
          Zurück
        </Button>
        <Button type="submit" className="flex-1" disabled={!preview}>
          Hinzufügen
        </Button>
      </div>
    </form>
  );
}
