"use client";

import { Camera, Check, Globe, Mic, Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Segmented } from "@/components/ui/choice";
import { Sheet } from "@/components/ui/sheet";
import { formatDecimalDe, formatNumberDe } from "@/lib/dates";
import { BASIC_FOODS_SOURCE, searchBasicFoods } from "@/lib/domain/nutrition/basic-foods";
import { MEAL_LABELS_DE, entryFromFood, manualEntry, unitOf, type DiaryEntry, type FoodItem, type MealSlot } from "@/lib/domain/nutrition/diary";
import { cn } from "@/lib/cn";
import { PORTION_LIMITS, foodKey, lastUsedAmount, mergePortions, validatePortion } from "@/lib/domain/nutrition/portions";
import { parseDecimal } from "@/lib/domain/workout/session";
import { preloadMyPortions, removeMyPortion, saveMyPortion, useMyPortions } from "@/lib/nutrition/my-portions";
import { saveEntries } from "@/lib/nutrition/store";
import { SavedStep } from "./saved-step";
import { lookupBarcode, searchFoods, searchOnline } from "@/server/food-actions";
import { BarcodeScanner } from "./barcode-scanner";
import { UserFoodForm } from "./user-food-form";

const SEARCH_DELAY_MS = 250;

/** Lebensmittel hinzufügen: Suche (eigene Datenbank beim Tippen, Open Food Facts auf Knopfdruck), Zuletzt, manuell. */
export function AddFoodSheet({
  open,
  onClose,
  date,
  slot: slotProp,
  label,
  slotName,
  recent,
  initialMode = "search",
  onCollect,
  onPhoto,
}: {
  open: boolean;
  onClose: () => void;
  date: string;
  slot: MealSlot;
  label: string | null;
  slotName: string;
  recent: DiaryEntry[];
  initialMode?: "search" | "scan" | "manual" | "saved";
  /** Statt ins Tagebuch zu speichern, Einträge zurückgeben (z. B. Zutaten für ein Rezept). */
  onCollect?: (entries: DiaryEntry[]) => void;
  /** Öffnet die KI-Erfassung einer ganzen Mahlzeit (Foto oder Sprache) für die gewählte Mahlzeit. */
  onPhoto?: (slot: MealSlot, input: "photo" | "voice") => void;
}) {
  // Die Mahlzeit ist immer sichtbar und änderbar; die Vorauswahl (z. B. nach Uhrzeit) ist nur ein Vorschlag.
  const [slotState, setSlotState] = useState<MealSlot | null>(null);
  const slot = slotState ?? slotProp;
  const slotTitle = slotState ? MEAL_LABELS_DE[slotState] : slotName;
  const canChooseSlot = !onCollect && slotProp !== "custom";
  const [modeState, setMode] = useState<"search" | "scan" | "manual" | "saved" | null>(null);
  const mode = modeState ?? initialMode;
  const [picked, setPicked] = useState<FoodItem | null>(null);
  const [manualName, setManualName] = useState("");
  const [creating, setCreating] = useState<{ barcode: string | null } | null>(null);
  // In dieser Sitzung eingetragene Lebensmittel: Das Blatt bleibt offen, damit mehrere am Stück erfasst werden können.
  const [added, setAdded] = useState<{ id: string; name: string; kcal: number | null }[]>([]);
  // Gerade eingetragene Einträge zuerst, damit „wie zuletzt“ auch innerhalb derselben Sitzung greift.
  const [sessionEntries, setSessionEntries] = useState<DiaryEntry[]>([]);
  const close = () => {
    setPicked(null);
    setAdded([]);
    setSessionEntries([]);
    setCreating(null);
    setMode(null);
    setManualName("");
    setSlotState(null);
    onClose();
  };
  useEffect(() => {
    if (open) preloadMyPortions();
  }, [open]);
  const meta = () => ({ id: crypto.randomUUID(), date, slot, label, now: new Date().toISOString() });
  const save = (entries: DiaryEntry[]) => (onCollect ? onCollect(entries) : saveEntries(entries));
  const saveAndContinue = (entry: DiaryEntry) => {
    save([entry]);
    setAdded((a) => [...a, { id: entry.id, name: entry.name, kcal: entry.nutrients.kcal }]);
    setSessionEntries((e) => [entry, ...e]);
    setPicked(null);
    if ("vibrate" in navigator) navigator.vibrate?.(10);
  };
  return (
    <Sheet open={open} onClose={close} title={picked ? `Menge · ${slotTitle}` : creating ? "Eigenes Lebensmittel" : `Zu ${slotTitle} hinzufügen`}>
      {creating && !picked ? (
        <UserFoodForm
          barcode={creating.barcode}
          onCancel={() => setCreating(null)}
          onCreated={(f) => {
            setCreating(null);
            setPicked(f);
          }}
        />
      ) : picked ? (
        <AmountStep
          food={picked}
          recent={sessionEntries.length ? [...sessionEntries, ...recent] : recent}
          onBack={() => setPicked(null)}
          onAdd={(quantity, portion) => saveAndContinue(entryFromFood(picked, { quantity, portion }, meta()))}
        />
      ) : (
        <div className="space-y-3">
          {added.length ? (
            <div className="flex items-center gap-3 rounded-xl bg-primary-soft px-3 py-2" role="status">
              <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden />
              <p className="min-w-0 flex-1 truncate text-sm">
                {added.length === 1 ? `${added[0].name} eingetragen` : `${added.length} Lebensmittel eingetragen`}
                {added.every((a) => a.kcal !== null) ? <span className="text-muted tabular"> · {formatNumberDe(added.reduce((s, a) => s + (a.kcal ?? 0), 0))} kcal</span> : null}
              </p>
              <Button size="sm" onClick={close}>
                Fertig
              </Button>
            </div>
          ) : null}
          {canChooseSlot ? <SlotChoice value={slot} onChange={setSlotState} /> : null}
          {onPhoto && !onCollect && !added.length ? (
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { input: "photo", label: "Fotografieren", Icon: Camera },
                  { input: "voice", label: "Einsprechen", Icon: Mic },
                ] as const
              ).map(({ input, label, Icon }) => (
                <button
                  key={input}
                  type="button"
                  onClick={() => {
                    const chosen = slot;
                    close();
                    onPhoto(chosen, input);
                  }}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-border text-sm font-medium hover:bg-surface-2"
                  aria-label={input === "photo" ? "Ganze Mahlzeit fotografieren" : "Ganze Mahlzeit einsprechen"}
                >
                  <Icon className="h-4 w-4 text-primary" aria-hidden /> {label}
                </button>
              ))}
            </div>
          ) : null}
          <Segmented
            name="Art der Eingabe"
            value={mode}
            onChange={setMode}
            options={[
              { value: "search", label: "Suchen" },
              { value: "scan", label: "Scannen" },
              ...(onCollect ? [] : [{ value: "saved" as const, label: "Gespeichert" }]),
              { value: "manual", label: "Manuell" },
            ]}
          />
          {mode === "saved" && !onCollect ? (
            <SavedStep
              meta={{ date, slot, label }}
              onAdd={(entries) => {
                saveEntries(entries);
                close();
              }}
            />
          ) : mode === "scan" ? (
            <ScanStep onPick={setPicked} onCreate={(barcode) => setCreating({ barcode })} />
          ) : mode === "search" ? (
            <SearchStep
              recent={recent}
              onPick={setPicked}
              onCreate={() => setCreating({ barcode: null })}
              onManual={(name) => {
                setManualName(name);
                setMode("manual");
              }}
              onRelog={(e) => saveAndContinue({ ...e, ...meta(), deletedAt: null, updatedAt: new Date().toISOString() })}
            />
          ) : (
            <ManualStep
              key={manualName}
              initialName={manualName}
              onAdd={(v) => {
                save([manualEntry(v, meta())]);
                close();
              }}
            />
          )}
        </div>
      )}
    </Sheet>
  );
}

const CHOOSABLE_SLOTS = ["breakfast", "lunch", "dinner", "snack"] as const satisfies readonly MealSlot[];

/** Kompakte Mahlzeitwahl oben im Blatt, damit Einträge nie unbemerkt in einer falschen Mahlzeit landen. */
function SlotChoice({ value, onChange }: { value: MealSlot; onChange: (s: MealSlot) => void }) {
  return (
    <div role="radiogroup" aria-label="Mahlzeit" className="grid grid-cols-4 gap-1">
      {CHOOSABLE_SLOTS.map((s) => (
        <button
          key={s}
          type="button"
          role="radio"
          aria-checked={value === s}
          onClick={() => onChange(s)}
          className={cn(
            "h-9 truncate rounded-full px-1 text-[13px] font-medium transition-colors",
            value === s ? "bg-text text-bg" : "bg-surface-2 text-muted hover:text-text",
          )}
        >
          {MEAL_LABELS_DE[s]}
        </button>
      ))}
    </div>
  );
}

function ScanStep({ onPick, onCreate }: { onPick: (f: FoodItem) => void; onCreate: (barcode: string) => void }) {
  const [state, setState] = useState<{ kind: "scanning" } | { kind: "loading"; code: string } | { kind: "missing"; code: string; message: string; notFound: boolean }>({ kind: "scanning" });
  const onDetected = useCallback(
    async (code: string) => {
      setState({ kind: "loading", code });
      try {
        const res = await lookupBarcode(code);
        if (res.ok && res.items[0]) onPick(res.items[0]);
        else setState({ kind: "missing", code, message: res.ok ? "Produkt nicht gefunden." : res.message, notFound: res.ok || Boolean(res.notFound) });
      } catch {
        setState({ kind: "missing", code, message: "Keine Verbindung. Die Produktsuche braucht Internet.", notFound: false });
      }
    },
    [onPick],
  );
  if (state.kind === "scanning") return <BarcodeScanner onDetected={onDetected} />;
  if (state.kind === "loading") return <p className="py-6 text-center text-sm text-muted">Suche Produkt {state.code} …</p>;
  return (
    <div className="space-y-3">
      <Notice tone="warning">
        {state.message} <span className="tabular">(Barcode {state.code})</span>
      </Notice>
      {state.notFound ? (
        <Button className="w-full" onClick={() => onCreate(state.code)}>
          Eigenes Lebensmittel mit diesem Barcode anlegen
        </Button>
      ) : null}
      <Button variant="secondary" className="w-full" onClick={() => setState({ kind: "scanning" })}>
        Erneut scannen
      </Button>
    </div>
  );
}

function SearchStep({
  recent,
  onPick,
  onRelog,
  onCreate,
  onManual,
}: {
  recent: DiaryEntry[];
  onPick: (f: FoodItem) => void;
  onRelog: (e: DiaryEntry) => void;
  onCreate: () => void;
  onManual: (name: string) => void;
}) {
  const [q, setQ] = useState("");
  const [local, setLocal] = useState<FoodItem[]>([]);
  const [online, setOnline] = useState<FoodItem[] | null>(null);
  const [busy, setBusy] = useState<"local" | "online" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [localFailed, setLocalFailed] = useState(false);
  const seq = useRef(0);
  // Grundnahrungsmittel liegen in der App selbst: auffindbar auch ohne Server und ohne Open Food Facts.
  const basic = useMemo(() => (q.trim().length >= 2 ? searchBasicFoods(q.trim()) : []), [q]);

  // Suche beim Tippen nur in der eigenen Datenbank; veraltete Antworten werden verworfen.
  useEffect(() => {
    const query = q.trim();
    const n = ++seq.current;
    if (query.length < 2) return;
    const t = setTimeout(async () => {
      setBusy("local");
      try {
        const res = await searchFoods(query);
        if (n === seq.current) {
          setLocal(res.items);
          setLocalFailed(false);
        }
      } catch {
        if (n === seq.current) {
          setLocal([]);
          setLocalFailed(true);
        }
      } finally {
        if (n === seq.current) setBusy(null);
      }
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(t);
  }, [q]);

  async function runOnline() {
    const query = q.trim();
    if (query.length < 2) return;
    const n = ++seq.current;
    setBusy("online");
    setMessage(null);
    try {
      const res = await searchOnline(query);
      if (n !== seq.current) return;
      if (res.ok) {
        setOnline(res.items);
        if (!res.items.length) setMessage("Keine Treffer mit Nährwerten. Du kannst das Lebensmittel manuell eintragen.");
      } else setMessage(`${res.message} Grundnahrungsmittel und die manuelle Eingabe funktionieren weiter.`);
    } catch {
      if (n === seq.current) setMessage("Keine Verbindung. Online-Suche ist nur mit Internet möglich.");
    } finally {
      if (n === seq.current) setBusy(null);
    }
  }

  const showing = q.trim().length >= 2;
  const ids = new Set(local.map((f) => f.id));
  const onlineOnly = (online ?? []).filter((f) => !f.id || !ids.has(f.id));
  return (
    <div className="space-y-3">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runOnline();
        }}
        className="relative"
      >
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
        <Input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOnline(null);
            setMessage(null);
            if (e.target.value.trim().length < 2) setLocal([]);
          }}
          placeholder="Lebensmittel, Marke oder Barcode"
          aria-label="Lebensmittel suchen"
          type="search"
          enterKeyHint="search"
          className="pl-9"
          autoFocus
        />
      </form>
      {showing ? (
        <>
          {basic.length || local.length ? (
            <FoodList items={[...basic, ...local]} onPick={onPick} />
          ) : busy === "local" ? (
            <p className="text-sm text-muted">Suche …</p>
          ) : null}
          {localFailed ? <Notice tone="warning">Deine gespeicherten Lebensmittel konnten gerade nicht durchsucht werden. Grundnahrungsmittel und manuelle Eingabe funktionieren weiter.</Notice> : null}
          {online === null ? (
            <Button variant="secondary" className="w-full" disabled={busy === "online"} onClick={runOnline}>
              <Globe className="h-4 w-4" /> {busy === "online" ? "Suche in Open Food Facts …" : `„${q.trim()}“ in Open Food Facts suchen`}
            </Button>
          ) : onlineOnly.length ? (
            <>
              <p className="pt-1 text-[13px] font-semibold uppercase tracking-wide text-muted">Open Food Facts</p>
              <FoodList items={onlineOnly} onPick={onPick} />
            </>
          ) : null}
          {message ? <Notice tone="warning">{message}</Notice> : null}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => onManual(q.trim())}>
              Manuell eintragen
            </Button>
            <Button variant="ghost" onClick={onCreate}>
              Lebensmittel anlegen
            </Button>
          </div>
          <p className="text-[12px] text-muted">
            Grundnahrungsmittel: {BASIC_FOODS_SOURCE}. Produktdaten von <a className="underline" href="https://world.openfoodfacts.org/">Open Food Facts</a> · <a className="underline" href="/catalog/README.txt" target="_blank" rel="noreferrer">ODbL 1.0</a> · <a className="underline" href="/catalog/off-de.jsonl.gz" download>DE-Daten laden</a>. Werte sind nicht von Spotter geprüft – bitte bei Bedarf mit der Verpackung abgleichen.
          </p>
        </>
      ) : recent.length ? (
        <>
          <p className="text-[13px] font-semibold uppercase tracking-wide text-muted">Häufig verwendet</p>
          <ul className="divide-y divide-border">
            {recent.map((e) => (
              <li key={e.id}>
                <button type="button" onClick={() => onRelog(e)} className="flex w-full items-baseline gap-3 px-1 py-2.5 text-left hover:bg-surface-2" aria-label={`${e.name} erneut eintragen`}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium">{e.name}</span>
                    <span className="block text-[13px] text-muted">{amountText(e)}</span>
                  </span>
                  <span className="shrink-0 text-sm text-muted tabular">{e.nutrients.kcal !== null ? `${formatNumberDe(e.nutrients.kcal)} kcal` : "– kcal"}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="text-[12px] text-muted">Antippen trägt dieselbe Menge erneut ein. Die Menge kannst du danach ändern.</p>
        </>
      ) : (
        <p className="text-sm text-muted">Suche nach Lebensmitteln oder trage sie manuell ein.</p>
      )}
    </div>
  );
}

export function amountText(e: Pick<DiaryEntry, "quantity" | "portionLabel" | "amountG">): string {
  if (e.quantity !== null && e.portionLabel) return `${formatDecimalDe(e.quantity)} × ${e.portionLabel}${e.amountG ? ` · ${formatDecimalDe(e.amountG, 1)} g` : ""}`;
  return e.amountG ? `${formatDecimalDe(e.amountG, 1)} g` : "ohne Mengenangabe";
}

function qualityText(f: FoodItem): string | null {
  if (f.source === "user") return "Eigenes Lebensmittel";
  if (f.quality === "incomplete") return "Nährwerte unvollständig";
  if (f.source === "open_food_facts") return "Open Food Facts";
  if (f.source === "spotter_curated") return f.id ? "Produktangaben · bitte prüfen" : "Grunddaten (USDA)";
  return null;
}

function FoodList({ items, onPick }: { items: FoodItem[]; onPick: (f: FoodItem) => void }) {
  return (
    <ul className="divide-y divide-border">
      {items.map((f, i) => (
        <li key={f.id ?? `${f.barcode ?? f.name}-${i}`}>
          <button type="button" onClick={() => onPick(f)} className="flex w-full items-baseline gap-3 px-1 py-2.5 text-left hover:bg-surface-2">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-medium">{f.name}</span>
              <span className="block truncate text-[13px] text-muted">
                {[f.brand, qualityText(f)].filter(Boolean).join(" · ")}
              </span>
            </span>
            <span className="shrink-0 text-right text-[13px] text-muted tabular">
              {f.per100.kcal !== null ? `${formatNumberDe(f.per100.kcal)} kcal` : "–"}
              <span className="block">
                {f.per100.proteinG !== null ? `${formatNumberDe(f.per100.proteinG, 1)} g P · ` : ""}je 100 {unitOf(f)}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function AmountStep({
  food,
  recent,
  onBack,
  onAdd,
}: {
  food: FoodItem;
  recent: DiaryEntry[];
  onBack: () => void;
  onAdd: (quantity: number, portion: FoodItem["portions"][number] | null) => void;
}) {
  const unit = unitOf(food);
  const own = useMyPortions();
  const portions = useMemo(() => mergePortions(food, own), [food, own]);
  const [initial] = useState(() => lastUsedAmount(food, portions, recent) ?? { portionIdx: portions.length ? 0 : -1, quantity: portions.length ? 1 : 100 });
  const [portionIdx, setPortionIdx] = useState<number>(initial.portionIdx);
  const portion = portionIdx >= 0 ? (portions[portionIdx] ?? null) : null;
  const [raw, setRaw] = useState(formatDecimalDe(initial.quantity, 1));
  const [adding, setAdding] = useState(false);
  const [pendingLabel, setPendingLabel] = useState<string | null>(null);
  if (pendingLabel) {
    const i = portions.findIndex((p) => p.ownId && p.label === pendingLabel);
    if (i >= 0) {
      setPendingLabel(null);
      setPortionIdx(i);
      setRaw("1");
    }
  }
  const qty = parseDecimal(raw);
  const preview = useMemo(() => {
    if (!qty || qty <= 0) return null;
    try {
      return entryFromFood(food, { quantity: qty, portion }, { id: "preview", date: "2000-01-01", slot: "snack", now: new Date().toISOString() });
    } catch {
      return null;
    }
  }, [food, qty, portion]);
  const n = preview?.nutrients;
  const v = (x: number | null | undefined, d = 0, u = "g") => (x === null || x === undefined ? "–" : `${formatNumberDe(x, d)} ${u}`);
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (preview && qty) onAdd(qty, portion ? { label: portion.label, grams: portion.grams, estimated: portion.estimated } : null);
      }}
    >
      <div>
        <p className="text-[17px] font-semibold">{food.name}</p>
        <p className="text-sm text-muted">{[food.brand, qualityText(food)].filter(Boolean).join(" · ")}</p>
      </div>
      <div className="grid grid-cols-[1fr_1.4fr] gap-2">
        <Field label="Menge" htmlFor="amount-qty">
          <Input id="amount-qty" value={raw} onChange={(e) => setRaw(e.target.value)} inputMode="decimal" autoFocus onFocus={(e) => e.target.select()} />
        </Field>
        <Field label="Einheit" htmlFor="amount-unit">
          <Select
            id="amount-unit"
            value={portionIdx}
            onChange={(e) => {
              const i = Number(e.target.value);
              setPortionIdx(i);
              setRaw(i >= 0 ? "1" : "100");
            }}
          >
            <option value={-1}>{unit}</option>
            {portions.map((p, i) => (
              <option key={`${p.ownId ?? "std"}-${p.label}`} value={i}>
                {p.label} ({formatDecimalDe(p.grams, 1)} {unit}){p.estimated ? ", geschätzt" : ""}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {adding ? (
        <OwnPortionForm
          food={food}
          unit={unit}
          onCancel={() => setAdding(false)}
          onSaved={(label) => {
            setAdding(false);
            // Neue Portion ist nach dem Speichern in `own`; Index im nächsten Rendern bestimmen.
            setPendingLabel(label);
          }}
        />
      ) : (
        <div className="-mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <button type="button" className="font-medium text-primary" onClick={() => setAdding(true)}>
            Eigene Portion anlegen
          </button>
          {portion?.ownId ? (
            <button
              type="button"
              className="text-muted underline-offset-2 hover:underline"
              onClick={async () => {
                const id = portion.ownId!;
                setPortionIdx(-1);
                setRaw("100");
                await removeMyPortion(id);
              }}
            >
              „{portion.label}“ entfernen
            </button>
          ) : null}
        </div>
      )}
      {qty === undefined || (qty !== null && qty <= 0) ? <p className="text-sm text-danger">Bitte eine Menge größer als 0 eingeben.</p> : null}
      <dl className="grid grid-cols-4 gap-2 rounded-xl bg-surface-2 p-3 text-center text-sm">
        <div>
          <dt className="text-xs text-muted">kcal</dt>
          <dd className="font-semibold tabular">{n?.kcal === null || !n ? "–" : formatNumberDe(n.kcal)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Protein</dt>
          <dd className="font-semibold tabular">{v(n?.proteinG, 1)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Kohlenh.</dt>
          <dd className="font-semibold tabular">{v(n?.carbsG, 1)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Fett</dt>
          <dd className="font-semibold tabular">{v(n?.fatG, 1)}</dd>
        </div>
      </dl>
      {preview?.amountG ? <p className="-mt-2 text-[13px] text-muted">Entspricht {formatDecimalDe(preview.amountG, 1)} {unit}.</p> : null}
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

/** Eigene Portion für dieses Lebensmittel, z. B. „1 Scoop“ = 30 g. Gilt nur für das eigene Konto. */
function OwnPortionForm({ food, unit, onCancel, onSaved }: { food: FoodItem; unit: "g" | "ml"; onCancel: () => void; onSaved: (label: string) => void }) {
  const [label, setLabel] = useState("");
  const [grams, setGrams] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    const g = parseDecimal(grams);
    const problem = validatePortion(label, g);
    if (problem) return setError(problem);
    setBusy(true);
    const res = await saveMyPortion(foodKey(food), label.trim(), g!).catch(() => ({ ok: false as const, message: "Keine Verbindung. Bitte später erneut versuchen." }));
    setBusy(false);
    if (!res.ok) return setError(res.message);
    onSaved(label.trim());
  };
  return (
    <div className="space-y-2 rounded-xl border border-border p-3" role="group" aria-label="Eigene Portion">
      <div className="grid grid-cols-[1.4fr_1fr] gap-2">
        <Field label="Bezeichnung" htmlFor="own-portion-label">
          <Input
            id="own-portion-label"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="z. B. 1 Scoop"
            maxLength={PORTION_LIMITS.maxLabel}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void submit();
              }
            }}
          />
        </Field>
        <Field label={`Menge in ${unit}`} htmlFor="own-portion-grams">
          <Input
            id="own-portion-grams"
            value={grams}
            onChange={(e) => setGrams(e.target.value)}
            inputMode="decimal"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void submit();
              }
            }}
          />
        </Field>
      </div>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <div className="flex gap-2">
        <Button type="button" size="sm" variant="secondary" onClick={onCancel}>
          Abbrechen
        </Button>
        <Button type="button" size="sm" onClick={() => void submit()} disabled={busy}>
          Portion speichern
        </Button>
      </div>
    </div>
  );
}

export interface ManualValues {
  name: string;
  kcal: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
}

const fmtVal = (v: number | null | undefined) => (v === null || v === undefined ? "" : formatDecimalDe(v, 1));

/** Manuelle Werte erfassen oder ändern (gleiche Prüfung beim Anlegen und Bearbeiten). */
export function ManualStep({
  onAdd,
  initial,
  submitLabel = "Eintragen",
  initialName = "",
}: {
  onAdd: (v: ManualValues) => void;
  initial?: Partial<ManualValues>;
  submitLabel?: string;
  initialName?: string;
}) {
  const [name, setName] = useState(initial?.name ?? initialName);
  const [vals, setVals] = useState({ kcal: fmtVal(initial?.kcal), proteinG: fmtVal(initial?.proteinG), carbsG: fmtVal(initial?.carbsG), fatG: fmtVal(initial?.fatG) });
  const [error, setError] = useState<string | null>(null);
  const fields: [keyof typeof vals, string][] = [
    ["kcal", "Kalorien (kcal)"],
    ["proteinG", "Protein (g)"],
    ["carbsG", "Kohlenhydrate (g)"],
    ["fatG", "Fett (g)"],
  ];
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const parsed = Object.fromEntries(fields.map(([k]) => [k, parseDecimal(vals[k])])) as Record<keyof typeof vals, number | null | undefined>;
        if (Object.values(parsed).some((x) => x === undefined)) return setError("Bitte nur Zahlen eingeben.");
        try {
          onAdd({ name, kcal: parsed.kcal ?? null, proteinG: parsed.proteinG ?? null, carbsG: parsed.carbsG ?? null, fatG: parsed.fatG ?? null });
        } catch (err) {
          setError((err as Error).message);
        }
      }}
    >
      <Field label="Bezeichnung" htmlFor="manual-name">
        <Input id="manual-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={160} placeholder="z. B. Pasta im Restaurant" />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        {fields.map(([k, l]) => (
          <Field key={k} label={l} htmlFor={`manual-${k}`}>
            <Input id={`manual-${k}`} value={vals[k]} onChange={(e) => setVals((v) => ({ ...v, [k]: e.target.value }))} inputMode="decimal" />
          </Field>
        ))}
      </div>
      <p className="text-[13px] text-muted">Nicht bekannte Werte leer lassen – sie werden als fehlend gezählt, nicht als 0.</p>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <Button type="submit" className="w-full">
        {submitLabel}
      </Button>
    </form>
  );
}
