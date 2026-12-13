"use client";

import { isEnabled } from "@/config/features";
import { Apple, Bookmark, Camera, ChevronLeft, ChevronRight, Coffee, Copy, Mic, Plus, Salad, ScanBarcode, Search, Soup, UtensilsCrossed, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { IconTile, listGroupClass } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { ProgressBar } from "@/components/ui/progress";
import { Sheet } from "@/components/ui/sheet";
import { UndoToast } from "@/components/ui/undo-toast";
import { cn } from "@/lib/cn";
import { countDe, formatDecimalDe, formatNumberDe } from "@/lib/dates";
import { MEAL_LABELS_DE, MEAL_SLOTS, copyEntries, deleteEntry, editManualEntry, mergeEntries, moveEntry, rescaleEntry, suggestSlot, summarizeDay, type DiaryEntry, type MealSlot } from "@/lib/domain/nutrition/diary";
import { parseDecimal } from "@/lib/domain/workout/session";
import { saveEntries, useDiaryStore } from "@/lib/nutrition/store";
import { collectionTotals, itemFromEntry } from "@/lib/domain/nutrition/collections";
import { saveCollection } from "@/server/collection-actions";
import { AddFoodSheet, ManualStep, amountText } from "./add-food-sheet";
import { MealScanner, type ScanInput } from "./meal-scanner";

/** Symbol je Mahlzeit (rein dekorativ, der Name steht daneben). */
const MEAL_ICONS: Record<MealSlot, LucideIcon> = {
  breakfast: Coffee,
  lunch: Salad,
  dinner: Soup,
  snack: Apple,
  custom: UtensilsCrossed,
};

export interface DayTarget {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

const syncText = {
  idle: null,
  pending: "Wird gespeichert …",
  syncing: "Wird gespeichert …",
  offline: "Offline – auf dem Gerät gesichert",
  error: "Übertragung fehlgeschlagen – wird wiederholt",
  auth: "Bitte erneut anmelden, Einträge bleiben gesichert",
} as const;

export function DiaryDay({
  date,
  dayLabel,
  prevDate,
  nextDate,
  entries,
  yesterday,
  recent,
  target,
  autoAdd = null,
  photoStatus = null,
}: {
  date: string;
  dayLabel: string;
  prevDate: string;
  nextDate: string;
  entries: DiaryEntry[];
  yesterday: DiaryEntry[];
  recent: DiaryEntry[];
  target: DayTarget | null;
  /** Direkt geöffneter Hinzufügen-Dialog (Schnellaktionen auf „Heute"). */
  autoAdd?: { slot: MealSlot; mode: "search" | "scan" | "photo" | "voice" } | null;
  /** Stand der Foto-Erfassung, damit vor dem Tippen erkennbar ist, ob sie nutzbar ist. Ohne Angabe: wie verfügbar. */
  photoStatus?: { available: boolean; locked: boolean; reason: string | null } | null;
}) {
  const { pending, sync } = useDiaryStore();
  const all = mergeEntries(entries, pending).filter((e) => e.date === date);
  const day = summarizeDay(all);
  const yesterdayLive = mergeEntries(yesterday, pending).filter((e) => e.date === prevDate && !e.deletedAt);
  const [add, setAdd] = useState<{ slot: MealSlot; label: string | null; name: string; mode?: "search" | "scan" | "manual" } | null>(
    autoAdd && autoAdd.mode !== "photo" && autoAdd.mode !== "voice" ? { slot: autoAdd.slot, label: null, name: MEAL_LABELS_DE[autoAdd.slot], mode: autoAdd.mode } : null,
  );
  type Target = { slot: MealSlot; label: string | null; name: string; input: ScanInput };
  const [photo, setPhoto] = useState<Target | null>(autoAdd?.mode === "photo" || autoAdd?.mode === "voice" ? { slot: autoAdd.slot, label: null, name: MEAL_LABELS_DE[autoAdd.slot], input: autoAdd.mode } : null);
  // Schnellzugriff (z. B. „Heute → Barcode“): Next.js hält die Seite nach dem Verlassen versteckt
  // am Leben, der Startzustand oben greift dann nur beim ersten Besuch. Effekte laufen aber bei jedem
  // Einblenden erneut, deshalb öffnet dieser Effekt das richtige Fenster bei jedem Aufruf.
  const autoSlot = autoAdd?.slot ?? null;
  const autoMode = autoAdd?.mode ?? null;
  useEffect(() => {
    if (!autoSlot || !autoMode) return;
    const t = { slot: autoSlot, label: null, name: MEAL_LABELS_DE[autoSlot] };
    if (autoMode === "photo" || autoMode === "voice") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Effekt läuft bei jedem Einblenden der Seite (Activity), genau das ist hier das Signal
      setAdd(null);
      setPhoto({ ...t, input: autoMode });
    } else {
      setPhoto(null);
      setAdd({ ...t, mode: autoMode });
    }
  }, [autoSlot, autoMode]);
  // Nicht eingerichtete Funktionen werden ausgeblendet statt als „nicht verfügbar“ angezeigt.
  // Gesperrt (kein Freischaltcode): in der Closed Beta ausgeblendet statt als Teaser (Feature Flag aiFoodLockedEntry).
  const photoUsable = !photoStatus || (photoStatus.available && (!photoStatus.locked || isEnabled("aiFoodLockedEntry")));
  const [photoSaved, setPhotoSaved] = useState<DiaryEntry[] | null>(null);
  const [edit, setEdit] = useState<DiaryEntry | null>(null);
  const [deleted, setDeleted] = useState<DiaryEntry | null>(null);
  const [saveMeal, setSaveMeal] = useState<{ slot: MealSlot; label: string; entries: DiaryEntry[] } | null>(null);
  const t = day.totals;

  const actions = (m: (typeof day.meals)[number]) => (
    <button
      type="button"
      onClick={() => setSaveMeal({ slot: m.slot, label: m.label, entries: m.entries })}
      className="inline-flex h-10 items-center gap-1 rounded-lg px-2 text-sm text-muted hover:bg-surface-2"
      aria-label={`${m.label} als Mahlzeit speichern`}
    >
      <Bookmark className="h-4 w-4" /> Speichern
    </button>
  );

  return (
    <div className="space-y-4">
      <nav className="flex items-center gap-2" aria-label="Tag wählen">
        <Link href={`/nutrition?date=${prevDate}`} aria-label="Vorheriger Tag" className="grid h-10 w-10 place-items-center rounded-full text-muted hover:bg-surface-2">
          <ChevronLeft className="h-5 w-5" />
        </Link>
        <p className="flex-1 text-center text-[15px] font-semibold">{dayLabel}</p>
        <Link href={`/nutrition?date=${nextDate}`} aria-label="Nächster Tag" className="grid h-10 w-10 place-items-center rounded-full text-muted hover:bg-surface-2">
          <ChevronRight className="h-5 w-5" />
        </Link>
      </nav>

      <section className="rounded-card bg-surface p-4" aria-label="Tagessumme">
        <div className="flex items-baseline justify-between">
          <p className="text-sm font-medium">Kalorien</p>
          <p className="tabular text-muted">
            <span className="text-2xl font-semibold text-text">{formatNumberDe(t.totals.kcal)}</span>
            {target ? ` / ${formatNumberDe(target.kcal)} kcal` : " kcal"}
          </p>
        </div>
        {target ? <ProgressBar value={t.totals.kcal} max={target.kcal} label="Kalorien" className="mt-2" /> : null}
        {target ? (
          <p className="mt-1 text-[13px] text-muted tabular">
            {t.totals.kcal <= target.kcal ? `Noch ${formatNumberDe(target.kcal - t.totals.kcal)} kcal` : `${formatNumberDe(t.totals.kcal - target.kcal)} kcal über dem Ziel`}
          </p>
        ) : null}
        <dl className="mt-3 grid grid-cols-3 gap-2 text-center text-sm">
          <Macro label="Protein" value={t.totals.proteinG} target={target?.proteinG} missing={t.missing.proteinG} />
          <Macro label="Kohlenhydrate" value={t.totals.carbsG} target={target?.carbsG} missing={t.missing.carbsG} />
          <Macro label="Fett" value={t.totals.fatG} target={target?.fatG} missing={t.missing.fatG} />
        </dl>
        {t.missing.kcal ? <p className="mt-2 text-[13px] text-warning">{countDe(t.missing.kcal, "Eintrag", "Einträge")} ohne Kalorienangabe {t.missing.kcal === 1 ? "ist" : "sind"} nicht enthalten.</p> : null}
        {syncText[sync] ? (
          <p className="mt-2 text-[12px] text-muted" role="status">
            {syncText[sync]}
          </p>
        ) : null}
      </section>

      {/* Schnellzugriffe: Suche und Barcode öffnen direkt die Eingabe für die passende Mahlzeit. */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => {
            const slot = suggestSlot(new Date().getHours());
            setAdd({ slot, label: null, name: MEAL_LABELS_DE[slot], mode: "search" });
          }}
          aria-label="Lebensmittel suchen"
          className={buttonClass("secondary", "md", "whitespace-nowrap px-2 text-sm")}
        >
          <Search className="h-4 w-4" aria-hidden /> Suchen
        </button>
        <button
          type="button"
          onClick={() => {
            const slot = suggestSlot(new Date().getHours());
            setAdd({ slot, label: null, name: MEAL_LABELS_DE[slot], mode: "scan" });
          }}
          className={buttonClass("secondary", "md", "whitespace-nowrap px-2 text-sm")}
        >
          <ScanBarcode className="h-4 w-4" aria-hidden /> Barcode<span className="sr-only"> scannen</span>
        </button>
      </div>

      {photoUsable ? (
        <div className="space-y-1">
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { input: "photo", label: "fotografieren", Icon: Camera },
                { input: "voice", label: "einsprechen", Icon: Mic },
              ] as const
            ).map(({ input, label, Icon }) => (
              <button
                key={input}
                type="button"
                onClick={() => {
                  const slot = suggestSlot(new Date().getHours());
                  setPhoto({ slot, label: null, name: MEAL_LABELS_DE[slot], input });
                }}
                aria-label={`Essen ${label}`}
                className={buttonClass("secondary", "md", "whitespace-nowrap px-2 text-sm")}
              >
                <Icon className="h-4 w-4 text-primary" aria-hidden />
                <span className="capitalize">{label}</span>
              </button>
            ))}
          </div>
          <p className="text-center text-[12px] text-muted">
            {photoStatus?.locked ? "Foto und Sprache (KI) nur mit Freischaltcode" : "KI-Schätzung · Mengen und Werte prüfen"}
          </p>
        </div>
      ) : null}

      {/* Mahlzeiten als gruppierte Liste mit Symbol, wie die Einheiten auf „Training“. */}
      <section aria-labelledby="meals-title" className="rounded-card bg-surface p-4">
        <h2 id="meals-title" className="mb-3 text-xl font-bold tracking-tight">
          Mahlzeiten
        </h2>
        <div className={listGroupClass}>
          {day.meals.map((m) => {
            const fromYesterday = yesterdayLive.filter((e) => e.slot === m.slot && (m.slot !== "custom" || (e.label ?? MEAL_LABELS_DE.custom) === m.label));
            const Icon = MEAL_ICONS[m.slot];
            const count = m.entries.length;
            return (
              <section key={`${m.slot}-${m.label}`} aria-label={m.label}>
                <div className="flex min-h-16 items-center gap-3 py-3 pl-3 pr-1">
                  <IconTile>
                    <Icon size={17} />
                  </IconTile>
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-[16px] font-semibold">{m.label}</h3>
                    {count ? (
                      <p className="text-[13px] text-muted tabular">{`${formatNumberDe(m.totals.totals.kcal)} kcal · ${countDe(count, "Eintrag", "Einträge")}`}</p>
                    ) : fromYesterday.length ? (
                      <button
                        type="button"
                        onClick={() => saveEntries(copyEntries(fromYesterday, { date }, () => crypto.randomUUID(), new Date().toISOString()))}
                        className="-my-1 inline-flex min-h-8 items-center gap-1 text-[13px] text-muted underline-offset-4 hover:text-text hover:underline"
                        aria-label={`Wie gestern: ${fromYesterday.length} ${fromYesterday.length === 1 ? "Eintrag" : "Einträge"} übernehmen`}
                      >
                        <Copy className="size-3.5" aria-hidden /> Wie gestern ({fromYesterday.length})
                      </button>
                    ) : (
                      <p className="text-[13px] text-muted">Noch leer</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setAdd({ slot: m.slot, label: m.slot === "custom" ? m.label : null, name: m.label })}
                    className="inline-flex h-11 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-2.5 text-sm font-medium text-primary hover:bg-surface-2"
                    aria-label={`Zu ${m.label} hinzufügen`}
                  >
                    <Plus className="h-4 w-4" /> Hinzufügen
                  </button>
                </div>
                {count ? (
                  <ul className="divide-y divide-border border-t border-border">
                    {m.entries.map((e) => (
                      <li key={e.id}>
                        <button type="button" onClick={() => setEdit(e)} className="flex w-full items-baseline gap-3 py-2.5 pl-[4.25rem] pr-3 text-left hover:bg-surface-2/60" aria-label={`${e.name} bearbeiten`}>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[15px]">{e.name}</span>
                            <span className="block text-[13px] text-muted tabular">
                              {amountText(e)}
                              {e.nutrients.proteinG !== null ? ` · ${formatNumberDe(e.nutrients.proteinG, 1)} g Protein` : ""}
                            </span>
                          </span>
                          <span className="shrink-0 text-sm tabular">{e.nutrients.kcal !== null ? formatNumberDe(e.nutrients.kcal) : "–"}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {count ? <div className="-mt-1 flex flex-wrap gap-1 pb-2 pl-[3.75rem] pr-2">{actions(m)}</div> : null}
              </section>
            );
          })}
        </div>
        <div className="mt-2">
          <CustomMealButton onPick={(label) => setAdd({ slot: "custom", label, name: label })} />
        </div>
      </section>

      <AddFoodSheet open={add !== null} onClose={() => setAdd(null)} date={date} slot={add?.slot ?? "snack"} label={add?.label ?? null} slotName={add?.name ?? ""} recent={recent} initialMode={add?.mode ?? "search"} />
      <MealScanner
        open={photo !== null}
        input={photo?.input ?? "photo"}
        onClose={() => setPhoto(null)}
        date={date}
        slot={photo?.slot ?? "snack"}
        label={photo?.label ?? null}
        onManual={() => {
          const p = photo;
          setPhoto(null);
          if (p) setAdd({ slot: p.slot, label: p.label, name: p.name, mode: "manual" });
        }}
        onSaved={(entries) => { setDeleted(null); setPhotoSaved(entries); }}
      />
      {photoSaved ? (
        <UndoToast
          text={`${photoSaved.length === 1 ? "1 Lebensmittel" : `${photoSaved.length} Lebensmittel`} eingetragen · ${formatNumberDe(photoSaved.reduce((s, e) => s + (e.nutrients.kcal ?? 0), 0))} kcal`}
          onTimeout={() => setPhotoSaved(null)}
          onUndo={() => {
            const now = new Date().toISOString();
            saveEntries(photoSaved.map((e) => deleteEntry(e, now)));
            setPhotoSaved(null);
          }}
        />
      ) : null}
      <EditEntrySheet entry={edit} onClose={() => setEdit(null)} onDeleted={(entry) => { setPhotoSaved(null); setDeleted(entry); }} />
      {deleted ? (
        // Rückgängig statt Bestätigungsdialog: Löschen ist sofort, aber 6 Sekunden umkehrbar.
        <UndoToast
          key={deleted.id}
          text={`„${deleted.name}“ gelöscht`}
          onTimeout={() => setDeleted(null)}
          onUndo={() => {
            saveEntries([{ ...deleted, deletedAt: null, updatedAt: new Date().toISOString() }]);
            setDeleted(null);
          }}
        />
      ) : null}
      <Sheet open={saveMeal !== null} onClose={() => setSaveMeal(null)} title="Als Mahlzeit speichern">
        {saveMeal ? <SaveMealForm key={saveMeal.slot + saveMeal.label} meal={saveMeal} onDone={() => setSaveMeal(null)} /> : null}
      </Sheet>
    </div>
  );
}

function Macro({ label, value, target, missing }: { label: string; value: number; target?: number; missing: number }) {
  return (
    <div className="rounded-xl bg-surface-2 p-2">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="font-semibold tabular">
        {formatNumberDe(value)}
        <span className="font-normal text-muted">{target ? ` / ${formatNumberDe(target)}` : ""} g</span>
      </dd>
      {missing ? <dd className="text-[12px] text-warning">{missing} ohne Angabe</dd> : null}
    </div>
  );
}

function CustomMealButton({ onPick }: { onPick: (label: string) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  if (!open)
    return (
      <Button variant="ghost" className="w-full" onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" /> Eigene Mahlzeit
      </Button>
    );
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        onPick(name.trim().slice(0, 60));
        setName("");
        setOpen(false);
      }}
    >
      <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Nach dem Training" aria-label="Name der Mahlzeit" autoFocus maxLength={60} />
      <Button type="submit">Weiter</Button>
    </form>
  );
}

function EditEntrySheet({ entry, onClose, onDeleted }: { entry: DiaryEntry | null; onClose: () => void; onDeleted: (e: DiaryEntry) => void }) {
  return (
    <Sheet open={entry !== null} onClose={onClose} title="Eintrag bearbeiten">
      {entry ? (
        entry.foodId === null && entry.amountG === null ? (
          <ManualEditForm key={entry.id} entry={entry} onClose={onClose} onDeleted={onDeleted} />
        ) : (
          <EditForm key={entry.id} entry={entry} onClose={onClose} onDeleted={onDeleted} />
        )
      ) : null}
    </Sheet>
  );
}

/** Manueller Eintrag ohne Menge: Name und Werte direkt ändern. */
function ManualEditForm({ entry, onClose, onDeleted }: { entry: DiaryEntry; onClose: () => void; onDeleted: (e: DiaryEntry) => void }) {
  const now = () => new Date().toISOString();
  const [slot, setSlot] = useState<MealSlot>(entry.slot);
  return (
    <div className="space-y-4">
      <Field label="Mahlzeit" htmlFor="edit-slot">
        <Select id="edit-slot" value={slot} onChange={(e) => setSlot(e.target.value as MealSlot)}>
          {MEAL_SLOTS.filter((s) => s !== "custom" || entry.slot === "custom").map((s) => (
            <option key={s} value={s}>
              {s === "custom" ? (entry.label ?? MEAL_LABELS_DE.custom) : MEAL_LABELS_DE[s]}
            </option>
          ))}
        </Select>
      </Field>
      <ManualStep
        initial={{ name: entry.name, ...entry.nutrients }}
        submitLabel="Änderungen speichern"
        onAdd={(v) => {
          const edited = editManualEntry(entry, v, now());
          saveEntries([slot !== entry.slot ? moveEntry(edited, slot, now()) : edited]);
          onClose();
        }}
      />
      <Button
        type="button"
        variant="danger"
        className="w-full"
        onClick={() => {
          saveEntries([deleteEntry(entry, now())]);
          onDeleted(entry);
          onClose();
        }}
      >
        Löschen
      </Button>
    </div>
  );
}

function EditForm({ entry, onClose, onDeleted }: { entry: DiaryEntry; onClose: () => void; onDeleted: (e: DiaryEntry) => void }) {
  const perUnit = entry.quantity && entry.amountG ? entry.amountG / entry.quantity : null;
  const [raw, setRaw] = useState(entry.quantity !== null && perUnit ? formatDecimalDe(entry.quantity) : entry.amountG !== null ? formatDecimalDe(entry.amountG, 1) : "");
  const [slot, setSlot] = useState<MealSlot>(entry.slot);
  const [error, setError] = useState<string | null>(null);
  const now = () => new Date().toISOString();
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        try {
          let next = entry;
          if (entry.amountG !== null) {
            const v = parseDecimal(raw);
            if (!v || v <= 0) throw new Error("Bitte eine Menge größer als 0 eingeben.");
            const grams = perUnit ? v * perUnit : v;
            if (Math.abs(grams - entry.amountG) > 0.01) next = rescaleEntry(entry, grams, now(), perUnit && entry.portionLabel ? { quantity: v, label: entry.portionLabel } : null);
          }
          if (slot !== entry.slot) next = moveEntry(next, slot, now());
          if (next !== entry) saveEntries([next]);
          onClose();
        } catch (err) {
          setError((err as Error).message);
        }
      }}
    >
      <p className="text-[17px] font-semibold">{entry.name}</p>
      {entry.amountG !== null ? (
        <Field label={perUnit && entry.portionLabel ? `Anzahl (${entry.portionLabel})` : "Menge (g bzw. ml)"} htmlFor="edit-amount">
          <Input id="edit-amount" value={raw} onChange={(e) => setRaw(e.target.value)} inputMode="decimal" onFocus={(e) => e.target.select()} />
        </Field>
      ) : (
        <Notice>Eintrag ohne Mengenangabe – die Menge lässt sich nicht ändern.</Notice>
      )}
      <Field label="Mahlzeit" htmlFor="edit-slot">
        <Select id="edit-slot" value={slot} onChange={(e) => setSlot(e.target.value as MealSlot)}>
          {MEAL_SLOTS.filter((s) => s !== "custom" || entry.slot === "custom").map((s) => (
            <option key={s} value={s}>
              {s === "custom" ? (entry.label ?? MEAL_LABELS_DE.custom) : MEAL_LABELS_DE[s]}
            </option>
          ))}
        </Select>
      </Field>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <div className="flex gap-2">
        <Button
          type="button"
          variant="danger"
          onClick={() => {
            saveEntries([deleteEntry(entry, now())]);
            onDeleted(entry);
            onClose();
          }}
        >
          Löschen
        </Button>
        <Button type="submit" className={cn("flex-1")}>
          Speichern
        </Button>
      </div>
    </form>
  );
}

function SaveMealForm({ meal, onDone }: { meal: { slot: MealSlot; label: string; entries: DiaryEntry[] }; onDone: () => void }) {
  const [name, setName] = useState(meal.label);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const items = meal.entries.map(itemFromEntry);
  const t = collectionTotals(items);
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setMessage(null);
        try {
          const res = await saveCollection({ kind: "meal", id: crypto.randomUUID(), name, slot: meal.slot === "custom" ? null : meal.slot, items });
          if (res.ok) {
            setMessage({ tone: "success", text: `„${name.trim()}“ gespeichert. Du findest sie beim Hinzufügen unter „Gespeichert“.` });
            setTimeout(onDone, 1200);
          } else setMessage({ tone: "danger", text: res.message });
        } catch {
          setMessage({ tone: "danger", text: "Keine Verbindung. Speichern ist nur online möglich." });
        } finally {
          setBusy(false);
        }
      }}
    >
      <Field label="Name" htmlFor="meal-name">
        <Input id="meal-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus />
      </Field>
      <p className="text-sm text-muted">
        {items.length} {items.length === 1 ? "Bestandteil" : "Bestandteile"}
        {t.nutrients.kcal !== null ? ` · ${formatNumberDe(t.nutrients.kcal)} kcal` : ""}: {items.map((i) => i.name).join(", ")}
      </p>
      <p className="text-[12px] text-muted">Gespeichert werden Mengen und Nährwerte wie jetzt eingetragen. Spätere Änderungen an Lebensmitteln ändern die Vorlage nicht.</p>
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
      <Button type="submit" className="w-full" disabled={busy || !name.trim() || message?.tone === "success"}>
        {busy ? "Wird gespeichert …" : "Mahlzeit speichern"}
      </Button>
    </form>
  );
}
