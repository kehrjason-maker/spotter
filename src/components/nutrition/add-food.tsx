"use client";

/**
 * Lebensmittel erfassen (Ernährung 2.0): eigene Ansicht je Mahlzeit.
 *
 * - Plus fügt sofort zur Auswahl hinzu (Haken, Zähler), ohne Detailseite und ohne Rückfrage.
 * - Die Auswahl bleibt beim Suchen, beim Schließen der Suche und beim Wechsel der Methode erhalten
 *   (auch nach Neuladen: je Person, Tag und Mahlzeit im Gerät gesichert).
 * - Erst „Speichern“ schreibt ins Tagebuch. Jede Position hat ihre feste Eintrags-ID, deshalb
 *   entstehen auch bei schnellem Doppeltippen keine Duplikate.
 */
import { Barcode, Camera, ChevronDown, Globe, History, Mic, Plus, Search, Trash2, UtensilsCrossed, User, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import { formatNumberDe } from "@/lib/dates";
import { BASIC_FOODS, BASIC_FOODS_SOURCE, searchBasicFoods } from "@/lib/domain/nutrition/basic-foods";
import { MEAL_LABELS_DE, entryFromFood, manualEntry, unitOf, type DiaryEntry, type FoodItem, type FoodPortion, type MealSlot } from "@/lib/domain/nutrition/diary";
import { FOOD_FILTERS, FOOD_FILTER_LABELS, FOOD_SORTS, FOOD_SORT_LABELS, rankFoods, usageIndex, type FoodFilter, type FoodSort } from "@/lib/domain/nutrition/food-ranking";
import { foodKey, mergePortions } from "@/lib/domain/nutrition/portions";
import {
  SELECTION_LIMIT,
  addItem,
  defaultServing,
  entryKey,
  hasKey,
  itemFromEntry,
  itemFromFood,
  finalizeSelection,
  removeItem,
  selectionTotals,
  updateServing,
  type SelectionItem,
  type Serving,
} from "@/lib/domain/nutrition/selection";
import { isEnabled } from "@/config/features";
import { forgetSearch, rememberSearch, useFavorites, useSearchHistory } from "@/lib/nutrition/favorites";
import { preloadMyPortions, useMyPortions } from "@/lib/nutrition/my-portions";
import { saveEntries, syncDiaryNow, useDiaryStore } from "@/lib/nutrition/store";
import { STORE_PREFIX, cachePage, pageCache, subscribeSel, useSelection } from "@/lib/nutrition/selection-store";
import { currentOwner } from "@/lib/workout/store";
import { getFoodHistory, listOwnFoods, lookupBarcode, searchFoodsPage, searchOnline } from "@/server/food-actions";
import { ManualStep, amountText } from "./add-food-sheet";
import { BarcodeScanner } from "./barcode-scanner";
import { AmountEditor, FoodDetailSheet, foodFromEntry, sourceText, type DetailState } from "./food-detail";
import { MealScanner } from "./meal-scanner";
import { dayLabel } from "./overview";
import { AddToggle, BottomBar, FocusHeader, useBack } from "./parts";
import { SavedStep } from "./saved-step";
import { UserFoodForm } from "./user-food-form";

type Method = "search" | "photo" | "barcode" | "voice" | "saved" | "own";
type HistoryEntry = DiaryEntry & { uses: number };

export interface PhotoStatus {
  available: boolean;
  locked: boolean;
  reason: string | null;
}

const SEARCH_DELAY_MS = 250;
const uuid = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();



const macroLine = (n: { carbsG: number | null; proteinG: number | null; fatG: number | null }) => {
  const f = (v: number | null) => (v === null ? "–" : formatNumberDe(v, v < 10 && v % 1 ? 1 : 0));
  return `K ${f(n.carbsG)} · E ${f(n.proteinG)} · F ${f(n.fatG)} g`;
};

export function AddFood({ date, today, slot, label, photo, initialMethod }: { date: string; today: string; slot: MealSlot; label: string | null; photo: PhotoStatus | null; initialMethod: Method | null }) {
  const mealName = slot === "custom" ? (label ?? MEAL_LABELS_DE.custom) : MEAL_LABELS_DE[slot];
  const back = useBack(`/nutrition${date === today ? "" : `?date=${date}`}`);
  const owner = useSyncExternalStore(subscribeSel, () => currentOwner() ?? "anon", () => "server");
  const [items, setItems] = useSelection(`${STORE_PREFIX}${owner}:${date}:${slot}:${label ?? ""}`);
  // Suchbegriff je Tag und Mahlzeit: bleibt beim Zurückgehen (Detail, andere Erfassungsart, Mahlzeitseite) erhalten.
  const searchKey = `${date}:${slot}:${label ?? ""}`;
  const [searchRun, setSearchRun] = useState(0);
  // KI-Erfassung: Knöpfe nur, wenn nutzbar (ohne Freischaltcode in der Closed Beta ausgeblendet). Ein Direktlink
  // (?method=photo) öffnet auch gesperrt den Scanner, der dann die Freischaltung anbietet.
  const [aiUnlocked, setAiUnlocked] = useState(false);
  const photoUsable = !photo || (photo.available && (!photo.locked || aiUnlocked || isEnabled("aiFoodLockedEntry")));
  const [method, setMethod] = useState<Method>(initialMethod && (initialMethod === "photo" || initialMethod === "voice" ? !photo || photo.available : true) ? initialMethod : "search");
  const [detail, setDetail] = useState<DetailState | null>(null);
  const [review, setReview] = useState(false);
  const [manual, setManual] = useState<string | null>(null);
  const [flash, setFlash] = useState<{ text: string; n: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const saving = useRef(false);
  // Die Seite bleibt nach dem Speichern verborgen erhalten (<Activity>): beim erneuten Öffnen wieder
  // speicherbereit. Die Sperre selbst verhindert nur doppelte Taps während eines Speicherns.
  useEffect(() => {
    saving.current = false;
  }, []);
  const own = useMyPortions();
  const [history, setHistory] = useState<HistoryEntry[] | null>(null);

  useEffect(() => {
    preloadMyPortions();
    let alive = true;
    getFoodHistory()
      .then((h) => alive && setHistory(h))
      .catch(() => alive && setHistory([]));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 1600);
    return () => clearTimeout(t);
  }, [flash]);

  const notify = (text: string) => setFlash((f) => ({ text, n: (f?.n ?? 0) + 1 }));
  // Noch nicht übertragene Einträge zählen schon als „zuletzt verwendet“ (z. B. direkt nacheinander erfasst).
  // Ebenso gerade übertragene, die im Serververlauf (beim Öffnen geladen) noch fehlen können.
  const { pending, synced } = useDiaryStore();
  const recent = useMemo<HistoryEntry[]>(() => {
    const local = [...pending, ...synced].filter((e) => !e.deletedAt).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const ids = new Set(local.map((e) => e.id));
    return [...local.map((e) => ({ ...e, uses: 1 })), ...(history ?? []).filter((h) => !ids.has(h.id))];
  }, [pending, synced, history]);
  const servingFor = useCallback((food: FoodItem): Serving => defaultServing(food, mergePortions(food, own), recent), [own, recent]);

  // Änderungen immer auf dem aktuellen Stand (nicht auf dem der letzten Darstellung): schnelles
  // Mehrfachtippen verliert nichts und erzeugt keine Duplikate.
  const put = (next: (prev: SelectionItem[]) => SelectionItem[], text?: string) => {
    try {
      setItems(next);
      setError(null);
      if (text) notify(text);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const toggleFood = (food: FoodItem) => {
    const key = foodKey(food);
    const adding = !hasKey(items, key);
    put((l) => (hasKey(l, key) ? removeItem(l, key) : addItem(l, itemFromFood(food, servingFor(food), uuid(), nowIso()))), adding ? `${food.name} hinzugefügt` : undefined);
  };
  const toggleEntry = (e: DiaryEntry) => {
    const key = entryKey(e);
    const adding = !hasKey(items, key);
    put((l) => (hasKey(l, key) ? removeItem(l, key) : addItem(l, itemFromEntry(e, uuid(), nowIso(), key))), adding ? `${e.name} hinzugefügt` : undefined);
  };
  const addEntries = (entries: DiaryEntry[], key: (e: DiaryEntry) => string) => {
    put((l) => entries.reduce((acc, e) => addItem(acc, itemFromEntry(e, e.id, nowIso(), key(e))), l), entries.length === 1 ? `${entries[0].name} hinzugefügt` : `${entries.length} Lebensmittel hinzugefügt`);
  };
  const addFood = (food: FoodItem, serving: Serving) => put((l) => addItem(l, itemFromFood(food, serving, uuid(), nowIso())), `${food.name} hinzugefügt`);

  const totals = selectionTotals(items).totals;
  const usage = useMemo(() => usageIndex(recent), [recent]);

  function save() {
    if (saving.current || !items.length) return;
    saving.current = true;
    try {
      saveEntries(finalizeSelection(items, { date, slot, label, now: nowIso() }));
      // Sofort übertragen (nicht erst nach der Verzögerung), die Ansicht wechselt gleich.
      void syncDiaryNow();
      setItems([]);
      // Erledigt: Beim nächsten Erfassen startet die Suche leer.
      forgetFoodSearch(searchKey);
      setSearchRun((n) => n + 1);
      back();
    } catch (e) {
      // Auswahl bleibt erhalten, damit nichts verloren geht.
      saving.current = false;
      setError((e as Error).message || "Speichern fehlgeschlagen. Deine Auswahl bleibt erhalten.");
    }
  }

  const methods: { id: Method; label: string; icon: typeof Search; show: boolean }[] = [
    { id: "search", label: "Suche", icon: Search, show: true },
    { id: "photo", label: "Foto", icon: Camera, show: photoUsable },
    { id: "barcode", label: "Barcode", icon: Barcode, show: true },
    { id: "voice", label: "Sprache/Text", icon: Mic, show: photoUsable },
    { id: "saved", label: "Mahlzeiten", icon: UtensilsCrossed, show: true },
    { id: "own", label: "Eigene", icon: User, show: true },
  ];

  return (
    <div className={cn("pb-28", items.length ? "pb-36" : "")}>
      <FocusHeader
        title={mealName}
        subtitle={dayLabel(date, today)}
        onBack={back}
        close
        right={
          <button
            type="button"
            onClick={() => setReview(true)}
            disabled={!items.length}
            aria-label={`Auswahl: ${items.length} Lebensmittel`}
            data-testid="selection-count"
            className={cn(
              "flex h-9 min-w-9 items-center justify-center gap-1 rounded-full px-3 text-[14px] font-semibold tabular transition-colors",
              items.length ? "bg-primary text-on-primary" : "bg-surface-2 text-muted",
            )}
          >
            <span key={items.length} className="motion-safe:animate-[pulse_0.4s_ease-out_1]">
              {items.length}
            </span>
          </button>
        }
      />

      {/* Methoden */}
      <div className="-mx-4 overflow-x-auto px-4 py-3 [scrollbar-width:none]" role="tablist" aria-label="Erfassungsart">
        <div className="flex w-max gap-2">
          {methods
            .filter((m) => m.show)
            .map((m) => (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={method === m.id}
                onClick={() => setMethod(m.id)}
                className={cn(
                  "flex h-10 items-center gap-1.5 rounded-full px-3.5 text-[14px] font-medium transition-colors",
                  method === m.id ? "bg-primary text-on-primary" : "bg-surface text-text hover:bg-surface-2",
                )}
              >
                <m.icon className="size-4" aria-hidden />
                {m.label}
              </button>
            ))}
        </div>
      </div>

      {error ? (
        <Notice tone="warning" className="mb-3">
          {error}
        </Notice>
      ) : null}

      {method === "search" || method === "photo" || method === "voice" ? (
        <SearchPanel
          key={searchRun}
          stateKey={searchKey}
          items={items}
          history={history}
          usage={usage}
          servingFor={servingFor}
          onToggleFood={toggleFood}
          onToggleEntry={toggleEntry}
          onOpenFood={(food) => setDetail({ kind: "food", food, serving: ((it) => (it ? servingOf(it.entry, mergePortions(food, own)) : servingFor(food)))(items.find((i) => i.key === foodKey(food))), selected: hasKey(items, foodKey(food)) })}
          onManual={(q) => setManual(q)}
          onOwn={() => setMethod("own")}
        />
      ) : null}
      {method === "barcode" ? (
        <BarcodePanel
          onFound={(food) => setDetail({ kind: "food", food, serving: servingFor(food), selected: hasKey(items, foodKey(food)) })}
          onSearch={() => setMethod("search")}
          onCreated={(food) => {
            addFood(food, servingFor(food));
            setMethod("search");
          }}
        />
      ) : null}
      {method === "saved" ? (
        <div className="space-y-3">
          <SavedStep
            meta={{ date, slot, label }}
            onAdd={(entries) => {
              addEntries(entries, (e) => `saved:${e.id}`);
              setMethod("search");
            }}
          />
          <Link href="/nutrition/recipes" className="block py-2 text-center text-[14px] font-medium text-primary">
            Rezepte und Mahlzeiten verwalten
          </Link>
        </div>
      ) : null}
      {method === "own" ? <OwnPanel items={items} servingFor={servingFor} onToggle={toggleFood} onOpen={(food) => setDetail({ kind: "food", food, serving: servingFor(food), selected: hasKey(items, foodKey(food)) })} onCreated={(food) => addFood(food, servingFor(food))} /> : null}

      {method === "photo" || method === "voice" ? (
        <MealScanner
          open
          input={method}
          date={date}
          slot={slot}
          label={label}
          onClose={() => setMethod("search")}
          onManual={() => {
            setMethod("search");
            setManual("");
          }}
          onCollect={(entries) => {
            setAiUnlocked(true);
            addEntries(entries, (e) => `scan:${e.id}`);
            setMethod("search");
          }}
        />
      ) : null}

      <FoodDetailSheet
        state={detail}
        onClose={() => setDetail(null)}
        onPick={(food, serving) => {
          addFood(food, serving);
          setDetail(null);
        }}
        onFoodChanged={(food, id) => {
          // Eigenes Lebensmittel geändert/gelöscht: bereits ausgewählte Position angleichen.
          const key = `food:${id}`;
          if (!food) put((l) => removeItem(l, key));
          else put((l) => (hasKey(l, key) ? updateServing(l.map((i) => (i.key === key ? { ...i, food } : i)), key, servingOf(l.find((i) => i.key === key)!.entry, mergePortions(food, own)), nowIso()) : l));
        }}
      />

      <Sheet open={manual !== null} onClose={() => setManual(null)} title="Manuell eintragen">
        {manual !== null ? (
          <ManualStep
            initialName={manual}
            submitLabel="Zur Auswahl hinzufügen"
            onAdd={(v) => {
              const e = manualEntry(v, { id: uuid(), date, slot, label, now: nowIso() });
              put((l) => addItem(l, itemFromEntry(e, e.id, nowIso(), `manual:${e.id}`)), `${e.name} hinzugefügt`);
              setManual(null);
            }}
          />
        ) : null}
      </Sheet>

      <SelectionSheet open={review} onClose={() => setReview(false)} items={items} setItems={setItems} onSave={save} />

      {/* Kurze Rückmeldung, ohne Dialog */}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+92px)] z-40 flex justify-center px-4">
        {flash ? (
          <p key={flash.n} className="max-w-full truncate rounded-full bg-surface-2 px-4 py-2 text-[13px] font-medium shadow-lg motion-safe:animate-[fade-in_0.15s_ease-out]">
            {flash.text}
          </p>
        ) : null}
      </div>

      {items.length ? (
        <BottomBar>
          <Button className="w-full" size="lg" onClick={save} data-testid="save-selection">
            {items.length === 1 ? "1 Lebensmittel" : `${items.length} Lebensmittel`} speichern · {formatNumberDe(totals.kcal)} kcal
          </Button>
        </BottomBar>
      ) : null}
    </div>
  );
}

/** Aktuelle Menge eines Eintrags als Portion (inkl. eigener Portionen) oder g/ml. */
function servingOf(e: DiaryEntry, portions: FoodPortion[]): Serving {
  if (e.quantity && e.portionLabel) {
    const plain = e.portionLabel.replace(/ \(geschätzt\)$/, "");
    const p = portions.find((x) => x.label === e.portionLabel || x.label === plain);
    if (p) return { quantity: e.quantity, portion: p };
  }
  return { quantity: e.amountG ?? 100, portion: null };
}

/* ----------------------------------------------------------------------------------------------
 * Suche
 * -------------------------------------------------------------------------------------------- */

type Results = { query: string; items: FoodItem[]; hasMore: boolean; status: "loading" | "ready" | "error" | "more"; message?: string };

function SearchPanel({
  stateKey,
  items,
  history,
  usage,
  servingFor,
  onToggleFood,
  onToggleEntry,
  onOpenFood,
  onManual,
  onOwn,
}: {
  /** Tag und Mahlzeit: Suchbegriff und Filter bleiben dafür in dieser Sitzung erhalten. */
  stateKey: string;
  items: SelectionItem[];
  history: HistoryEntry[] | null;
  usage: ReturnType<typeof usageIndex>;
  servingFor: (f: FoodItem) => Serving;
  onToggleFood: (f: FoodItem) => void;
  onToggleEntry: (e: DiaryEntry) => void;
  onOpenFood: (f: FoodItem) => void;
  onManual: (q: string) => void;
  onOwn: () => void;
}) {
  const [q, setQ] = useState("");
  const [focused, setFocused] = useState(false);
  const [filter, setFilter] = useState<FoodFilter>("all");
  const [sort, setSort] = useState<FoodSort>("relevance");
  const [sortOpen, setSortOpen] = useState(false);
  const [res, setRes] = useState<Results | null>(null);
  const [online, setOnline] = useState<{ items: FoodItem[] | null; busy: boolean; message: string | null }>({ items: null, busy: false, message: null });
  const [ownFoods, setOwnFoods] = useState<FoodItem[] | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const seq = useRef(0);
  const favs = useFavorites();
  const searches = useSearchHistory();
  const favKeys = useMemo(() => new Set(favs.map((f) => f.key)), [favs]);
  const query = q.trim();
  const active = query.length >= 2;
  // Nach dem Zurückkommen (neu eingehängt oder neu geladen) den letzten Suchbegriff wiederherstellen.
  // Layout-Effekt: läuft im selben Schritt wie das Einhängen. Hat jemand schon getippt oder steht im
  // Feld, gilt das (sonst hinge Tippen direkt nach dem Laden an den wiederhergestellten Begriff an).
  useLayoutEffect(() => {
    const typed = input.current?.value ?? "";
    // Steht der Cursor schon im Feld (Tag/Mahlzeit kommen erst nach dem Lesen der URL), nichts überschreiben.
    if (!typed && document.activeElement === input.current) return;
    const saved = readSearch(stateKey);
    if (!typed && !saved) return;
    setQ((cur) => cur || typed || saved?.q || "");
    if (saved) setFilter((cur) => (cur === "all" ? saved.filter : cur));
  }, [stateKey]);
  useEffect(() => {
    writeSearch(stateKey, { q, filter });
  }, [stateKey, q, filter]);

  // Seite laden; veraltete Antworten (Tippen geht weiter) werden verworfen.
  const load = useCallback(async (term: string, offset: number) => {
    const n = ++seq.current;
    const key = `${term.toLowerCase()}|${offset}`;
    const hit = pageCache.get(key);
    if (hit) {
      setRes((r) => ({ query: term, items: offset && r ? [...r.items, ...hit.items] : hit.items, hasMore: hit.hasMore, status: "ready" }));
      return;
    }
    setRes((r) => (offset && r ? { ...r, status: "more" } : { query: term, items: r?.query === term ? r.items : [], hasMore: false, status: "loading" }));
    try {
      const page = await searchFoodsPage(term, offset);
      if (n !== seq.current) return;
      if (!page.ok) return setRes((r) => ({ query: term, items: offset && r ? r.items : [], hasMore: false, status: "error", message: page.message }));
      cachePage(key, { items: page.items, hasMore: page.hasMore });
      setRes((r) => ({ query: term, items: offset && r ? [...r.items, ...page.items] : page.items, hasMore: page.hasMore, status: "ready" }));
    } catch {
      if (n === seq.current) setRes((r) => ({ query: term, items: offset && r ? r.items : [], hasMore: false, status: "error", message: "Keine Verbindung. Grundlebensmittel und Verlauf funktionieren weiter." }));
    }
  }, []);

  useEffect(() => {
    if (!active) {
      seq.current++;
      return;
    }
    const t = setTimeout(() => void load(query, 0), SEARCH_DELAY_MS);
    return () => clearTimeout(t);
  }, [query, active, load]);

  useEffect(() => {
    if (filter === "own" && !ownFoods) listOwnFoods().then(setOwnFoods, () => setOwnFoods([]));
  }, [filter, ownFoods]);

  // Weitere Treffer beim Scrollen.
  const sentinel = useRef<HTMLDivElement>(null);
  const canMore = !!res && res.status === "ready" && res.hasMore && res.query === query;
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !canMore) return;
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) void load(query, res!.items.length);
    });
    io.observe(el);
    return () => io.disconnect();
  }, [canMore, load, query, res]);

  async function runOnline() {
    if (!active) return;
    rememberSearch(query);
    setOnline({ items: null, busy: true, message: null });
    try {
      const r = await searchOnline(query);
      if (r.ok) setOnline({ items: r.items, busy: false, message: r.items.length ? null : "Keine weiteren Treffer mit Nährwerten." });
      else setOnline({ items: null, busy: false, message: r.message });
    } catch {
      setOnline({ items: null, busy: false, message: "Keine Verbindung. Online-Suche ist nur mit Internet möglich." });
    }
  }

  const pick = (f: FoodItem) => {
    if (active) rememberSearch(query);
    onToggleFood(f);
  };

  const ranked = useMemo(() => {
    if (!active) return [];
    const basic = searchBasicFoods(query, 8);
    return rankFoods([...(res?.query === query ? res.items : []), ...basic], { filter, sort, favorites: favKeys, usage });
  }, [active, query, res, filter, sort, favKeys, usage]);
  const onlineOnly = useMemo(() => {
    const seen = new Set(ranked.map(foodKey));
    return (online.items ?? []).filter((f) => !seen.has(foodKey(f)));
  }, [online.items, ranked]);

  const showHistory = focused && !query && searches.length > 0;

  return (
    <div>
      {/* Suchfeld */}
      <form
        role="search"
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (active) rememberSearch(query);
          input.current?.blur();
        }}
      >
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-muted" aria-hidden />
          <input
            ref={input}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setOnline({ items: null, busy: false, message: null });
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => setTimeout(() => setFocused(false), 150)}
            placeholder="Lebensmittel, Marke oder Barcode"
            aria-label="Lebensmittel suchen"
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            className="h-12 w-full rounded-2xl border border-border bg-surface pl-10 pr-10 text-[16px] text-text placeholder:text-muted focus:border-primary focus:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {q ? (
            <button
              type="button"
              aria-label="Suchbegriff löschen"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setQ("");
                input.current?.focus();
              }}
              className="absolute right-1 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full text-muted"
            >
              <X className="size-4" />
            </button>
          ) : null}
        </div>
        {focused || q ? (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setQ("");
              setFocused(false);
              input.current?.blur();
            }}
            className="h-11 shrink-0 px-1 text-[15px] font-medium text-primary"
          >
            Abbrechen
          </button>
        ) : null}
      </form>

      {/* Letzte Suchen */}
      {showHistory ? (
        <div className="mt-3" aria-label="Letzte Suchen">
          <p className="mb-1 text-[12px] font-semibold uppercase tracking-wide text-muted">Letzte Suchen</p>
          <ul>
            {searches.map((s) => (
              <li key={s} className="flex items-center">
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => setQ(s)} className="flex h-11 min-w-0 flex-1 items-center gap-3 px-1 text-left text-[15px]">
                  <History className="size-4 shrink-0 text-muted" aria-hidden />
                  <span className="truncate">{s}</span>
                </button>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => forgetSearch(s)} aria-label={`„${s}“ aus dem Verlauf entfernen`} className="grid size-11 place-items-center text-muted">
                  <X className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <>
          {/* Filter und Sortierung */}
          <div className="-mx-4 mt-3 flex items-center gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
            {FOOD_FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
                className={cn("h-8 shrink-0 rounded-full border px-3 text-[13px] font-medium", filter === f ? "border-primary bg-primary-soft text-primary" : "border-border text-muted")}
              >
                {FOOD_FILTER_LABELS[f]}
              </button>
            ))}
            <button type="button" onClick={() => setSortOpen(true)} className="flex h-8 shrink-0 items-center gap-1 rounded-full border border-border px-3 text-[13px] font-medium text-muted" aria-label={`Sortierung: ${FOOD_SORT_LABELS[sort]}`}>
              {FOOD_SORT_LABELS[sort]} <ChevronDown className="size-3.5" aria-hidden />
            </button>
          </div>
          <Sheet open={sortOpen} onClose={() => setSortOpen(false)} title="Sortieren nach">
            <ul className="space-y-1">
              {FOOD_SORTS.map((s) => (
                <li key={s}>
                  <button
                    type="button"
                    onClick={() => {
                      setSort(s);
                      setSortOpen(false);
                    }}
                    aria-pressed={sort === s}
                    className={cn("flex h-12 w-full items-center rounded-xl px-3 text-left text-[15px]", sort === s ? "bg-primary-soft font-semibold text-primary" : "hover:bg-surface-2")}
                  >
                    {FOOD_SORT_LABELS[s]}
                  </button>
                </li>
              ))}
            </ul>
          </Sheet>

          {active ? (
            <div className="mt-2">
              {ranked.length ? (
                <ul className="divide-y divide-border" aria-label="Suchergebnisse">
                  {ranked.map((f) => (
                    <FoodRow key={foodKey(f)} food={f} serving={servingFor(f)} selected={hasKey(items, foodKey(f))} favorite={favKeys.has(foodKey(f))} onToggle={() => pick(f)} onOpen={() => onOpenFood(f)} />
                  ))}
                </ul>
              ) : null}
              {res?.status === "loading" && !ranked.length ? <RowsSkeleton /> : null}
              {res?.status === "error" ? (
                <Notice tone="warning" className="mt-2">
                  {res.message}
                </Notice>
              ) : null}
              {res?.status === "ready" && !ranked.length ? (
                <p className="py-6 text-center text-[14px] text-muted">{filter === "all" ? `Keine Treffer für „${query}“.` : `Keine Treffer für „${query}“ in „${FOOD_FILTER_LABELS[filter]}“.`}</p>
              ) : null}
              <div ref={sentinel} />
              {res?.status === "more" ? <p className="py-3 text-center text-[13px] text-muted">Weitere Treffer werden geladen …</p> : null}

              {onlineOnly.length ? (
                <>
                  <p className="mt-4 text-[12px] font-semibold uppercase tracking-wide text-muted">Open Food Facts (online)</p>
                  <ul className="divide-y divide-border">
                    {onlineOnly.map((f) => (
                      <FoodRow key={foodKey(f)} food={f} serving={servingFor(f)} selected={hasKey(items, foodKey(f))} favorite={favKeys.has(foodKey(f))} onToggle={() => pick(f)} onOpen={() => onOpenFood(f)} />
                    ))}
                  </ul>
                </>
              ) : null}
              {online.message ? (
                <Notice tone="warning" className="mt-2">
                  {online.message}
                </Notice>
              ) : null}
              <div className="mt-4 space-y-2">
                {online.items === null && (filter === "all" || filter === "products") ? (
                  <Button variant="secondary" className="w-full" disabled={online.busy} onClick={runOnline}>
                    <Globe className="size-4" /> {online.busy ? "Suche in Open Food Facts …" : "Weitere Produkte online suchen"}
                  </Button>
                ) : null}
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="ghost" onClick={() => onManual(query)}>
                    Manuell eintragen
                  </Button>
                  <Button variant="ghost" onClick={onOwn}>
                    Neu anlegen
                  </Button>
                </div>
              </div>
              <p className="mt-3 text-[11px] leading-relaxed text-muted">
                Grundlebensmittel: {BASIC_FOODS_SOURCE}. Produktdaten: <a className="underline" href="https://world.openfoodfacts.org/">Open Food Facts</a> (
                <a className="underline" href="/catalog/README.txt" target="_blank" rel="noreferrer">
                  ODbL
                </a>
                ), ungeprüft – Verpackung vergleichen.
              </p>
            </div>
          ) : (
            <>
              <DefaultList filter={filter} sort={sort} history={history} favs={favs} favKeys={favKeys} ownFoods={ownFoods} items={items} servingFor={servingFor} onToggleFood={onToggleFood} onToggleEntry={onToggleEntry} onOpenFood={onOpenFood} />
              <div className="mt-4 grid grid-cols-2 gap-2">
                <Button variant="ghost" onClick={() => onManual("")}>
                  Manuell eintragen
                </Button>
                <Button variant="ghost" onClick={onOwn}>
                  Neu anlegen
                </Button>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

/** Ohne Suchbegriff: häufig/zuletzt verwendete Lebensmittel, Favoriten, eigene, sonst Grundlebensmittel. */
function DefaultList({
  filter,
  sort,
  history,
  favs,
  favKeys,
  ownFoods,
  items,
  servingFor,
  onToggleFood,
  onToggleEntry,
  onOpenFood,
}: {
  filter: FoodFilter;
  sort: FoodSort;
  history: HistoryEntry[] | null;
  favs: { key: string; food: FoodItem }[];
  favKeys: Set<string>;
  ownFoods: FoodItem[] | null;
  items: SelectionItem[];
  servingFor: (f: FoodItem) => Serving;
  onToggleFood: (f: FoodItem) => void;
  onToggleEntry: (e: DiaryEntry) => void;
  onOpenFood: (f: FoodItem) => void;
}) {
  const foodRow = (f: FoodItem) => <FoodRow key={foodKey(f)} food={f} serving={servingFor(f)} selected={hasKey(items, foodKey(f))} favorite={favKeys.has(foodKey(f))} onToggle={() => onToggleFood(f)} onOpen={() => onOpenFood(f)} />;
  if (filter === "favorites" || (sort === "favorites" && filter === "all" && favs.length)) {
    if (!favs.length) return <Empty text="Noch keine Favoriten. Im Lebensmitteldetail mit dem Stern markieren." />;
    return <List title="Favoriten">{favs.map((f) => foodRow(f.food))}</List>;
  }
  if (filter === "own") {
    if (!ownFoods) return <RowsSkeleton />;
    if (!ownFoods.length) return <Empty text="Noch keine eigenen Lebensmittel. Unter „Eigene“ anlegen." />;
    return <List title="Eigene Lebensmittel">{ownFoods.map(foodRow)}</List>;
  }
  if (filter === "basic") return <List title="Grundlebensmittel">{BASIC_FOODS.slice(0, 60).map((b) => foodRow(b.food))}</List>;
  if (history === null) return <RowsSkeleton />;
  let list = history.filter((e) => !e.deletedAt);
  if (filter === "products") list = list.filter((e) => e.foodId);
  if (!list.length) {
    if (filter === "products") return <Empty text="Noch keine Produkte verwendet. Suche nach Name, Marke oder Barcode." />;
    return <List title="Grundlebensmittel">{BASIC_FOODS.slice(0, 25).map((b) => foodRow(b.food))}</List>;
  }
  const recent = sort === "recent";
  list = [...list].sort((a, b) => (recent ? b.updatedAt.localeCompare(a.updatedAt) : b.uses - a.uses || b.updatedAt.localeCompare(a.updatedAt)));
  return (
    <List title={recent ? "Zuletzt verwendet" : "Häufig verwendet"} hint="Plus übernimmt die zuletzt verwendete Menge.">
      {list.map((e) => (
        <EntryRow key={e.id} entry={e} selected={hasKey(items, entryKey(e))} onToggle={() => onToggleEntry(e)} onOpen={() => {
          const f = foodFromEntry(e);
          if (f) onOpenFood(f);
          else onToggleEntry(e);
        }} />
      ))}
    </List>
  );
}

function List({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="mt-3">
      <p className="text-[12px] font-semibold uppercase tracking-wide text-muted">{title}</p>
      <ul className="divide-y divide-border">{children}</ul>
      {hint ? <p className="mt-2 text-[12px] text-muted">{hint}</p> : null}
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="py-8 text-center text-[14px] text-muted">{text}</p>;
}

function RowsSkeleton() {
  return (
    <div className="mt-3 space-y-3" aria-label="Lädt" role="status">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="h-12 animate-pulse rounded-xl bg-surface" />
      ))}
    </div>
  );
}

function FoodRow({ food, serving, selected, favorite, onToggle, onOpen }: { food: FoodItem; serving: Serving; selected: boolean; favorite: boolean; onToggle: () => void; onOpen: () => void }) {
  let e: DiaryEntry | null = null;
  try {
    e = entryFromFood(food, serving, { id: "row", date: "2000-01-01", slot: "snack", now: "2000-01-01T00:00:00Z" });
  } catch {
    e = null;
  }
  const src = sourceText(food);
  return (
    <li className="flex items-center gap-1">
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 py-2.5 pl-1 text-left" aria-label={`${food.name}${food.brand ? `, ${food.brand}` : ""}: Details`}>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-[15px] font-medium">{food.name}</span>
            {favorite ? <span className="text-[11px] text-primary" aria-label="Favorit">★</span> : null}
          </span>
          <span className="block truncate text-[13px] text-muted">
            {[food.brand, e ? amountText(e) : null].filter(Boolean).join(" · ")}
          </span>
          <span className="block truncate text-[12px] text-muted tabular">
            {e ? macroLine(e.nutrients) : null}
            {src ? <span className="text-muted/80"> · {src}</span> : null}
          </span>
        </span>
        <span className="shrink-0 text-right text-[14px] font-semibold tabular">{e?.nutrients.kcal !== null && e?.nutrients.kcal !== undefined ? `${formatNumberDe(e.nutrients.kcal)} kcal` : "– kcal"}</span>
      </button>
      <AddToggle selected={selected} onClick={onToggle} label={food.name} />
    </li>
  );
}

function EntryRow({ entry, selected, onToggle, onOpen }: { entry: DiaryEntry; selected: boolean; onToggle: () => void; onOpen: () => void }) {
  return (
    <li className="flex items-center gap-1">
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 py-2.5 pl-1 text-left" aria-label={`${entry.name}: Details`}>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-medium">{entry.name}</span>
          <span className="block truncate text-[13px] text-muted">{amountText(entry)}</span>
          <span className="block truncate text-[12px] text-muted tabular">{macroLine(entry.nutrients)}</span>
        </span>
        <span className="shrink-0 text-[14px] font-semibold tabular">{entry.nutrients.kcal !== null ? `${formatNumberDe(entry.nutrients.kcal)} kcal` : "– kcal"}</span>
      </button>
      <AddToggle selected={selected} onClick={onToggle} label={entry.name} />
    </li>
  );
}

/* ----------------------------------------------------------------------------------------------
 * Barcode
 * -------------------------------------------------------------------------------------------- */

function BarcodePanel({ onFound, onSearch, onCreated }: { onFound: (f: FoodItem) => void; onSearch: () => void; onCreated: (f: FoodItem) => void }) {
  type S = { kind: "scanning" } | { kind: "loading"; code: string } | { kind: "found"; code: string; food: FoodItem } | { kind: "missing"; code: string; message: string; notFound: boolean } | { kind: "create"; code: string };
  const [state, setState] = useState<S>({ kind: "scanning" });
  const busy = useRef(false);
  const onDetected = useCallback(
    async (code: string) => {
      // Ein Scan = ein Ergebnis: weitere Erkennungen bis zum nächsten „Scannen“ ignorieren.
      if (busy.current) return;
      busy.current = true;
      setState({ kind: "loading", code });
      try {
        const res = await lookupBarcode(code);
        if (res.ok && res.items[0]) {
          setState({ kind: "found", code, food: res.items[0] });
          onFound(res.items[0]);
        } else setState({ kind: "missing", code, message: res.ok ? "Produkt nicht gefunden." : res.message, notFound: res.ok || Boolean(res.notFound) });
      } catch {
        setState({ kind: "missing", code, message: "Keine Verbindung. Die Produktsuche braucht Internet.", notFound: false });
      }
    },
    [onFound],
  );
  const again = () => {
    busy.current = false;
    setState({ kind: "scanning" });
  };
  if (state.kind === "scanning") return <BarcodeScanner onDetected={onDetected} />;
  if (state.kind === "loading") return <p className="py-10 text-center text-[14px] text-muted">Suche Produkt {state.code} …</p>;
  if (state.kind === "create")
    return (
      <UserFoodForm
        barcode={state.code}
        onCancel={again}
        onCreated={(f) => {
          busy.current = false;
          onCreated(f);
        }}
      />
    );
  if (state.kind === "found")
    return (
      <div className="space-y-3 py-4">
        <div className="rounded-card bg-surface p-4">
          <p className="text-[15px] font-semibold">{state.food.name}</p>
          <p className="text-[13px] text-muted">{[state.food.brand, `Barcode ${state.code}`].filter(Boolean).join(" · ")}</p>
        </div>
        <Button className="w-full" onClick={() => onFound(state.food)}>
          Menge wählen und hinzufügen
        </Button>
        <Button variant="secondary" className="w-full" onClick={again}>
          <Barcode className="size-4" /> Weiteren Barcode scannen
        </Button>
      </div>
    );
  return (
    <div className="space-y-3 py-2">
      <Notice tone="warning">
        {state.message} <span className="tabular">(Barcode {state.code})</span>
      </Notice>
      {state.notFound ? (
        <Button className="w-full" onClick={() => setState({ kind: "create", code: state.code })}>
          <Plus className="size-4" /> Eigenes Lebensmittel mit diesem Barcode anlegen
        </Button>
      ) : null}
      <Button variant="secondary" className="w-full" onClick={onSearch}>
        <Search className="size-4" /> Manuell suchen
      </Button>
      <Button variant="ghost" className="w-full" onClick={again}>
        Erneut scannen
      </Button>
    </div>
  );
}

/* ----------------------------------------------------------------------------------------------
 * Eigene Lebensmittel
 * -------------------------------------------------------------------------------------------- */

function OwnPanel({ items, servingFor, onToggle, onOpen, onCreated }: { items: SelectionItem[]; servingFor: (f: FoodItem) => Serving; onToggle: (f: FoodItem) => void; onOpen: (f: FoodItem) => void; onCreated: (f: FoodItem) => void }) {
  const [foods, setFoods] = useState<FoodItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [creating, setCreating] = useState(false);
  const favs = useFavorites();
  const favKeys = useMemo(() => new Set(favs.map((f) => f.key)), [favs]);
  useEffect(() => {
    let alive = true;
    listOwnFoods().then(
      (f) => alive && setFoods(f),
      () => alive && (setFoods([]), setFailed(true)),
    );
    return () => {
      alive = false;
    };
  }, []);
  if (creating)
    return (
      <UserFoodForm
        barcode={null}
        onCancel={() => setCreating(false)}
        onCreated={(f) => {
          setFoods((l) => [f, ...(l ?? [])]);
          setCreating(false);
          onCreated(f);
        }}
      />
    );
  return (
    <div className="space-y-3">
      <Button variant="secondary" className="w-full" onClick={() => setCreating(true)}>
        <Plus className="size-4" /> Neues Lebensmittel anlegen
      </Button>
      {failed ? <Notice tone="warning">Eigene Lebensmittel konnten nicht geladen werden.</Notice> : null}
      {foods === null ? (
        <RowsSkeleton />
      ) : foods.length ? (
        <List title="Eigene Lebensmittel" hint="Nur für dich sichtbar. Antippen zum Ansehen, Bearbeiten oder Löschen.">
          {foods.map((f) => (
            <FoodRow key={foodKey(f)} food={f} serving={servingFor(f)} selected={hasKey(items, foodKey(f))} favorite={favKeys.has(foodKey(f))} onToggle={() => onToggle(f)} onOpen={() => onOpen(f)} />
          ))}
        </List>
      ) : (
        <Empty text="Noch keine eigenen Lebensmittel." />
      )}
    </div>
  );
}

/* ----------------------------------------------------------------------------------------------
 * Auswahl prüfen
 * -------------------------------------------------------------------------------------------- */

function SelectionSheet({ open, onClose, items, setItems, onSave }: { open: boolean; onClose: () => void; items: SelectionItem[]; setItems: (f: (i: SelectionItem[]) => SelectionItem[]) => void; onSave: () => void }) {
  const t = selectionTotals(items).totals;
  const [editing, setEditing] = useState<string | null>(null);
  const own = useMyPortions();
  useEffect(() => {
    if (open && !items.length) onClose();
  }, [open, items.length, onClose]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`Auswahl (${items.length}${items.length >= SELECTION_LIMIT ? `, max. ${SELECTION_LIMIT}` : ""})`}
      footer={
        <Button className="w-full" size="lg" onClick={onSave}>
          {items.length === 1 ? "1 Lebensmittel" : `${items.length} Lebensmittel`} speichern · {formatNumberDe(t.kcal)} kcal
        </Button>
      }
    >
      <div className="mb-3 grid grid-cols-4 gap-2 rounded-xl bg-surface-2 p-3 text-center tabular">
        {[
          ["kcal", formatNumberDe(t.kcal)],
          ["Kohlenh.", `${formatNumberDe(t.carbsG, 1)} g`],
          ["Eiweiß", `${formatNumberDe(t.proteinG, 1)} g`],
          ["Fett", `${formatNumberDe(t.fatG, 1)} g`],
        ].map(([l, v]) => (
          <div key={l}>
            <p className="text-[15px] font-semibold">{v}</p>
            <p className="text-[11px] text-muted">{l}</p>
          </div>
        ))}
      </div>
      <ul className="divide-y divide-border">
        {items.map((i) => {
          const food = i.food ?? foodFromEntry(i.entry);
          const portions = food ? mergePortions(food, own) : [];
          return (
            <li key={i.key} className="py-2">
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setEditing(editing === i.key ? null : i.key)} disabled={!food} className="min-w-0 flex-1 text-left" aria-expanded={editing === i.key} aria-label={`${i.entry.name}: Menge ändern`}>
                  <span className="block truncate text-[15px] font-medium">{i.entry.name}</span>
                  <span className="block text-[13px] text-muted">
                    {amountText(i.entry)} · {i.entry.nutrients.kcal !== null ? `${formatNumberDe(i.entry.nutrients.kcal)} kcal` : "kcal unbekannt"}
                  </span>
                </button>
                <button type="button" onClick={() => setItems((l) => removeItem(l, i.key))} aria-label={`${i.entry.name} entfernen`} className="grid size-11 place-items-center rounded-full text-muted hover:text-danger">
                  <Trash2 className="size-4" />
                </button>
              </div>
              {editing === i.key && food ? (
                <div className="mt-2 rounded-xl bg-surface-2 p-3">
                  <AmountEditor
                    unit={unitOf(food)}
                    portions={portions}
                    serving={servingOf(i.entry, portions)}
                    onChange={(s) =>
                      setItems((l) => {
                        try {
                          return i.food ? updateServing(l, i.key, s, nowIso()) : updateServing(l.map((x) => (x.key === i.key ? { ...x, food: null } : x)), i.key, s, nowIso());
                        } catch {
                          return l;
                        }
                      })
                    }
                  />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}

const SEARCH_PREFIX = "spotter:food-search:";

function readSearch(key: string): { q: string; filter: FoodFilter } | null {
  try {
    const raw = JSON.parse(sessionStorage.getItem(SEARCH_PREFIX + key) ?? "null") as { q?: unknown; filter?: unknown } | null;
    if (!raw || typeof raw.q !== "string") return null;
    const filter = typeof raw.filter === "string" && raw.filter in FOOD_FILTER_LABELS ? (raw.filter as FoodFilter) : "all";
    return { q: raw.q, filter };
  } catch {
    return null;
  }
}

function writeSearch(key: string, v: { q: string; filter: FoodFilter }) {
  try {
    if (!v.q && v.filter === "all") sessionStorage.removeItem(SEARCH_PREFIX + key);
    else sessionStorage.setItem(SEARCH_PREFIX + key, JSON.stringify(v));
  } catch {
    /* privater Modus o. Ä.: dann nur ohne Wiederherstellung */
  }
}

function forgetFoodSearch(key: string) {
  try {
    sessionStorage.removeItem(SEARCH_PREFIX + key);
  } catch {
    /* egal */
  }
}
