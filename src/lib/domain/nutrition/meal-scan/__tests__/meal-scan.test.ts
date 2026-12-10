import { describe, expect, it } from "vitest";
import { sanitizeCorrection, sanitizeScan, type AiScan } from "../schema";
import { addItem, answerQuestion, buildDraft, findItem, portionChoices, removeItem, replaceFood, saveBlockers, setAmount, summarize, toCollectionItems, toDiaryEntries, type MealDraft } from "../draft";
import { applyCorrection, measureGrams, parseCorrection } from "../correction";
import { findReference, isReference, referenceCatalog, referenceFood } from "../references";
import { correctionHints, costMicroUsd, dailyScanLimit, limitMessage, matchingSavedMeals } from "../usage";

// USDA-IDs aus dem Referenzkatalog
const RICE = 169757; // Reis, weiß, gekocht – 130 kcal/100 g
const CHICKEN = 171078; // Hähnchenbrust, gebraten – 187 kcal
const BROCCOLI = 169967; // Brokkoli, gekocht – 35 kcal
const OIL = 172336; // Rapsöl – 884 kcal
const COLA = 174852;
const COLA_ZERO = 175099;
const TOMATO_SAUCE = 171192;
const CREAM_SAUCE = 171191; // Käsesoße (Beispiel für „Sahne-/Käsebasis“)

function scan(partial: Partial<AiScan> = {}): AiScan {
  return {
    isFood: true,
    imageIssue: "none",
    mealName: "Reis mit Hähnchen",
    items: [
      { name: "Reis, gekocht", referenceId: RICE, searchTerm: null, identification: "certain", visibility: "visible", grams: 200, gramsLow: 150, gramsHigh: 260, portionReasoning: "halber Teller", packaged: null },
      { name: "Hähnchenbrust, gebraten", referenceId: CHICKEN, searchTerm: null, identification: "likely", visibility: "visible", grams: 150, gramsLow: 120, gramsHigh: 180, portionReasoning: "handflächengroß", packaged: null },
      { name: "Brokkoli", referenceId: BROCCOLI, searchTerm: null, identification: "certain", visibility: "visible", grams: 80, gramsLow: 60, gramsHigh: 110, portionReasoning: "", packaged: null },
    ],
    questions: [
      {
        question: "Wurde das Hähnchen mit Öl gebraten?",
        itemIndex: 1,
        options: [
          { label: "Ja, ca. 1 EL", effect: { type: "add", referenceId: OIL, grams: 10, factor: null } },
          { label: "Nein", effect: { type: "none", referenceId: null, grams: null, factor: null } },
        ],
      },
    ],
    notes: [],
    ...partial,
  };
}

let n = 0;
const key = () => `k${++n}`;
const draftOf = (s: AiScan = scan()): MealDraft => buildDraft(sanitizeScan(s, isReference)!, [], key);

describe("Prüfung der KI-Antwort", () => {
  it("verwirft unbekannte Referenz-IDs statt zu raten", () => {
    const s = sanitizeScan(scan({ items: [{ ...scan().items[0], referenceId: 999999 }] }), isReference)!;
    expect(s.items[0].referenceId).toBeNull();
  });

  it("ordnet Mengenbereiche (untere ≤ Schätzung ≤ obere) und begrenzt Ausreißer", () => {
    const s = sanitizeScan(scan({ items: [{ ...scan().items[0], grams: 9000, gramsLow: 12000, gramsHigh: 50 }] }), isReference)!;
    expect(s.items[0]).toMatchObject({ grams: 3000, gramsHigh: 3000 });
    expect(s.items[0].gramsLow).toBeLessThanOrEqual(3000);
  });

  it("verwirft Rückfragen mit weniger als zwei gültigen Antworten", () => {
    const s = sanitizeScan(
      scan({ questions: [{ question: "Soße?", itemIndex: 0, options: [{ label: "x", effect: { type: "add", referenceId: 1, grams: 10, factor: null } }, { label: "Nein", effect: { type: "none", referenceId: null, grams: null, factor: null } }] }] }),
      isReference,
    )!;
    expect(s.questions).toEqual([]);
  });

  it("lehnt Antworten ab, die nicht dem Vertrag entsprechen", () => {
    expect(sanitizeScan({ items: "nope" }, isReference)).toBeNull();
  });

  it("übernimmt Etikettwerte nur, wenn sie physikalisch möglich sind", () => {
    const base = scan().items[0];
    const ok = sanitizeScan(scan({ items: [{ ...base, referenceId: null, packaged: { brand: "X", product: "Skyr", barcode: "4001234567890x", label: { basis: "100g", kcal: 63, proteinG: 11, carbsG: 4, fatG: 0.2, fiberG: null } } }] }), isReference)!;
    expect(ok.items[0].packaged?.label?.kcal).toBe(63);
    expect(ok.items[0].packaged?.barcode).toBe("4001234567890"); // Nicht-Ziffern entfernt; Prüfziffer prüft der Server
    const bad = sanitizeScan(scan({ items: [{ ...base, packaged: { brand: null, product: null, barcode: null, label: { basis: "100g", kcal: 400, proteinG: 80, carbsG: 30, fatG: 10, fiberG: null } } }] }), isReference)!;
    expect(bad.items[0].packaged?.label).toBeNull();
  });
});

describe("Nährwerte aus Referenzdaten (deterministisch)", () => {
  it("berechnet Summen nur aus Datenbankwerten × Menge", () => {
    const s = summarize(draftOf());
    // 200 g Reis (260) + 150 g Hähnchen (280,5) + 80 g Brokkoli (28) = 568,5 → 569 (Rundung je Bestandteil)
    expect(s.kcal).toBeGreaterThanOrEqual(567);
    expect(s.kcal).toBeLessThanOrEqual(570);
    expect(s.nutrients.proteinG).toBeGreaterThan(50);
  });

  it("zeigt eine Spanne mit größter Unsicherheit (offene Öl-Frage)", () => {
    const s = summarize(draftOf());
    expect(s.showRange).toBe(true);
    expect(s.low).toBeLessThan(s.kcal);
    expect(s.high).toBeGreaterThan(s.kcal + 80); // inkl. möglichem Bratöl (~88 kcal)
    expect(s.biggest).not.toBeNull();
  });

  it("exakte Mengen und beantwortete Fragen verkleinern die Spanne", () => {
    let d = draftOf();
    const before = summarize(d);
    for (const it of d.items) d = setAmount(d, it.key, it.grams, true);
    d = answerQuestion(d, 0, 1, key);
    const after = summarize(d);
    expect(after.high - after.low).toBe(0);
    expect(after.high - after.low).toBeLessThan(before.high - before.low);
  });

  it("Bestandteile ohne Nährwertquelle zählen nicht und blockieren das Speichern", () => {
    const d = draftOf(scan({ items: [{ ...scan().items[0], referenceId: null, searchTerm: "Dönersoße" }] }));
    const s = summarize(d);
    expect(s.unknown).toHaveLength(1);
    expect(s.missing.kcal).toBe(1);
    expect(s.kcal).toBe(0);
    expect(saveBlockers(d)[0]).toContain("fehlen Nährwerte");
  });

  it("nutzt Etikettwerte für verpackte Produkte", () => {
    const base = scan().items[0];
    const d = draftOf(scan({ items: [{ ...base, name: "Skyr", referenceId: null, grams: 150, gramsLow: 150, gramsHigh: 150, packaged: { brand: "Marke", product: "Skyr Natur", barcode: null, label: { basis: "100g", kcal: 63, proteinG: 11, carbsG: 4, fatG: 0.2, fiberG: null } } }], questions: [] }));
    expect(d.items[0].match).toBe("label");
    expect(summarize(d).kcal).toBe(95);
  });
});

describe("Bearbeiten", () => {
  it("Mengenänderung rechnet alle Werte sofort neu", () => {
    let d = draftOf();
    const rice = d.items[0];
    d = setAmount(d, rice.key, 100);
    expect(summarize(d).kcal).toBeLessThan(summarize(draftOf()).kcal);
    expect(d.items[0]).toMatchObject({ grams: 100, low: 100, high: 100, exact: true });
  });

  it("bietet Klein/Mittel/Groß nur bei unsicheren Mengen", () => {
    const d = draftOf();
    expect(portionChoices(d.items[0]).map((p) => p.grams)).toEqual([150, 200, 260]);
    const exact = setAmount(d, d.items[0].key, 210);
    expect(portionChoices(exact.items[0])).toEqual([]);
  });

  it("Antwort auf Rückfrage fügt Öl hinzu; andere Antwort nimmt es zurück", () => {
    let d = draftOf();
    d = answerQuestion(d, 0, 0, key);
    expect(d.items.some((it) => it.referenceId === OIL)).toBe(true);
    d = answerQuestion(d, 0, 1, key);
    expect(d.items.some((it) => it.referenceId === OIL)).toBe(false);
    expect(d.questions[0].answer).toBe(1);
  });

  it("Austausch/Skalierung per Rückfrage ist umkehrbar", () => {
    const s = scan({
      items: [{ ...scan().items[0], name: "Soße", referenceId: TOMATO_SAUCE, grams: 100, gramsLow: 80, gramsHigh: 120 }],
      questions: [
        {
          question: "Ist die Soße auf Sahne- oder Tomatenbasis?",
          itemIndex: 0,
          options: [
            { label: "Tomate", effect: { type: "none", referenceId: null, grams: null, factor: null } },
            { label: "Sahne/Käse", effect: { type: "replace", referenceId: CREAM_SAUCE, grams: null, factor: null } },
          ],
        },
      ],
    });
    let d = draftOf(s);
    d = answerQuestion(d, 0, 1, key);
    expect(d.items[0].food?.name).toBe(referenceFood(CREAM_SAUCE)!.name);
    d = answerQuestion(d, 0, 0, key);
    expect(d.items[0].food?.name).toBe(referenceFood(TOMATO_SAUCE)!.name);
  });

  it("Entfernen passt Rückfragen an (Frage zum entfernten Bestandteil entfällt)", () => {
    const d = draftOf();
    const removed = removeItem(d, d.items[1].key);
    expect(removed.items).toHaveLength(2);
    expect(removed.questions).toHaveLength(0);
    const removedFirst = removeItem(d, d.items[0].key);
    expect(removedFirst.questions[0].itemIndex).toBe(0);
  });

  it("Speichern erzeugt je Bestandteil einen Tagebucheintrag mit Snapshot", () => {
    const d = draftOf();
    const entries = toDiaryEntries(d, { date: "2026-12-07", slot: "lunch", now: "2026-12-07T12:00:00.000Z", id: key });
    expect(entries).toHaveLength(3);
    expect(entries[0]).toMatchObject({ date: "2026-12-07", slot: "lunch", amountG: 200, foodId: null, quantity: null });
    expect(entries[0].nutrients.kcal).toBe(260);
    expect(toCollectionItems(d)).toHaveLength(3);
  });
});

describe("Korrektur in natürlicher Sprache (lokal, ohne KI)", () => {
  const ctx = { resolve: (t: string, like: string | null) => findReference(t, like), key };

  it.each([
    ["Das sind 200 g Reis.", [{ op: "set_amount", target: "reis", grams: 200 }]],
    ["Ich habe nur die Hälfte gegessen.", [{ op: "scale", target: null, factor: 0.5 }]],
    ["Das ist kein Rindfleisch, sondern Pute.", [{ op: "replace", target: "rindfleisch", term: "pute" }]],
    ["Füge einen Esslöffel Olivenöl hinzu.", [{ op: "add", target: null, term: "olivenoel", measure: { quantity: 1, unit: "EL" } }]],
    ["Das Getränk ist Cola Zero.", [{ op: "replace", target: "getraenk", term: "cola zero" }]],
    ["Das Hähnchen wurde ohne Öl gebraten.", [{ op: "remove", target: "oel" }]],
    ["Reis 1,5 kg", [{ op: "set_amount", target: "reis", grams: 1500 }]],
    ["Pute statt Hähnchen", [{ op: "replace", target: "haehnchen", term: "pute" }]],
    ["1 EL Olivenöl dazu", [{ op: "add", target: null, term: "olivenoel", measure: { quantity: 1, unit: "EL" } }]],
    ["30 g Parmesan extra", [{ op: "add", target: null, term: "parmesan", grams: 30 }]],
    ["doppelt Reis", [{ op: "scale", target: "reis", factor: 2 }]],
  ])("versteht „%s“", (text, ops) => {
    expect(parseCorrection(text)).toEqual(ops);
  });

  it("gibt null zurück, wenn der Satz nicht verstanden wird (dann KI)", () => {
    expect(parseCorrection("hmm keine ahnung was das war")).toBeNull();
  });

  it("wendet Angaben an: Menge exakt, Austausch in gleicher Zubereitung", () => {
    let d = draftOf(scan({ items: [...scan().items, { ...scan().items[0], name: "Cola", referenceId: COLA, grams: 330, gramsLow: 330, gramsHigh: 330 }] }));
    const ops = parseCorrection("Das sind 200 g Reis. Das Getränk ist Cola Zero.")!;
    const out = applyCorrection(d, ops, ctx);
    expect(out.failed).toEqual([]);
    d = out.draft;
    expect(d.items[0]).toMatchObject({ grams: 200, exact: true });
    expect(d.items[3].food?.name).toBe(referenceFood(COLA_ZERO)!.name);

    const pute = applyCorrection(d, parseCorrection("Das ist kein Hähnchen, sondern Pute.")!, ctx);
    expect(pute.draft.items[1].food?.name).toMatch(/Pute.*gegart/);
  });

  it("„nur die Hälfte“ halbiert alle Bestandteile", () => {
    const d = draftOf();
    const out = applyCorrection(d, parseCorrection("Ich habe nur die Hälfte gegessen")!, ctx);
    expect(out.draft.items.map((i) => i.grams)).toEqual([100, 75, 40]);
  });

  it("„Füge einen Esslöffel Olivenöl hinzu“ nutzt die EL-Portion der Referenz", () => {
    const out = applyCorrection(draftOf(), parseCorrection("Füge einen Esslöffel Olivenöl hinzu")!, ctx);
    const oil = out.draft.items.at(-1)!;
    expect(oil.food?.name).toBe("Olivenöl");
    expect(oil.grams).toBe(13.5);
  });

  it("„ohne Öl“ entfernt zugesetztes Öl bzw. meldet, dass keins erfasst ist", () => {
    const withOil = answerQuestion(draftOf(), 0, 0, key);
    const removed = applyCorrection(withOil, parseCorrection("ohne Öl")!, ctx);
    expect(removed.draft.items.some((i) => i.referenceId === OIL)).toBe(false);
    const none = applyCorrection(draftOf(), parseCorrection("ohne Öl")!, ctx);
    expect(none.applied).toEqual(["Kein zugesetztes Fett enthalten"]);
  });

  it("meldet Fehler einzeln, ohne andere Angaben zu verwerfen", () => {
    const out = applyCorrection(draftOf(), [{ op: "set_amount", target: "pizza", grams: 100 }, { op: "set_amount", target: "reis", grams: 180 }], ctx);
    expect(out.failed).toHaveLength(1);
    expect(out.draft.items[0].grams).toBe(180);
  });

  it("prüft KI-Korrekturen und verwirft Unsinn", () => {
    expect(sanitizeCorrection({ understood: true, ops: [{ op: "set_amount", target: "Reis", grams: 99999, factor: null, term: null, referenceId: null }] }, isReference)).toBeNull();
    expect(sanitizeCorrection({ understood: true, ops: [{ op: "add", target: null, grams: 10, factor: null, term: "Olivenöl", referenceId: 171413 }] }, isReference)).toEqual([
      { op: "add", target: null, term: "Olivenöl", referenceId: 171413, grams: 10 },
    ]);
    expect(sanitizeCorrection({ understood: false, ops: [] }, isReference)).toBeNull();
  });

  it("Haushaltsmaße: EL/TL aus Portionen, sonst Standardwerte", () => {
    expect(measureGrams(referenceFood(OIL)!, { quantity: 2, unit: "TL" })).toBe(9);
    expect(measureGrams(referenceFood(RICE)!, { quantity: 1, unit: "EL" })).toBe(15);
  });
});

describe("Zuordnung und Katalog", () => {
  it("Katalog enthält jede Referenz genau einmal und ist stabil sortiert", () => {
    const lines = referenceCatalog().split("\n");
    expect(new Set(lines).size).toBe(lines.length);
    expect(lines.length).toBeGreaterThan(150);
    expect(referenceCatalog()).toBe(referenceCatalog());
  });

  it("findet Bestandteile über Wortanfänge und Synonyme", () => {
    const d = draftOf();
    expect(findItem(d, "das Hähnchen")?.key).toBe(d.items[1].key);
    expect(findItem(d, "Reis")?.key).toBe(d.items[0].key);
    expect(findItem(d, "Pizza")).toBeNull();
  });

  it("bevorzugt die gleiche Zubereitung beim Austausch", () => {
    expect(findReference("Pute", "Hähnchenbrust, gebraten")?.name).toMatch(/gegart/);
    expect(findReference("Hähnchen", "Hähnchenbrust, roh")?.name).toBe("Hähnchenbrust, roh");
    expect(findReference("xyzq")).toBeNull();
  });

  it("Nutzer kann Lebensmittel tauschen und hinzufügen", () => {
    let d = draftOf();
    d = replaceFood(d, d.items[0].key, referenceFood(169704)!, 169704);
    expect(d.items[0]).toMatchObject({ identification: "certain", match: "reference" });
    d = addItem(d, referenceFood(COLA)!, 330, key());
    expect(d.items).toHaveLength(4);
  });
});

describe("Kosten, Limits, Personalisierung", () => {
  it("berechnet Kosten aus Token und Listenpreis, unbekanntes Modell = unbekannt", () => {
    expect(costMicroUsd("claude-opus-5-5", { inputTokens: 3000, outputTokens: 1000, cacheReadTokens: 0, cacheWriteTokens: 0 })).toBe(32_000);
    expect(costMicroUsd("unbekannt", { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 })).toBeNull();
  });

  it("Limits je Plan", () => {
    expect(dailyScanLimit("free", { freePerDay: 3, proPerDay: 30 })).toBe(3);
    expect(dailyScanLimit("pro", { freePerDay: 3, proPerDay: 30 })).toBe(30);
  });

  it("nennt beim Tageslimit die Zahl und den manuellen Weg", () => {
    expect(limitMessage(10)).toContain("alle 10 KI-Erfassungen");
    expect(limitMessage(10)).toContain("manuell");
  });

  it("erkennt wiederholte Mengenkorrekturen, ignoriert Einzelfälle und kleine Abweichungen", () => {
    const hints = correctionHints([
      { name: "Reis", referenceId: RICE, aiGrams: 200, finalGrams: 150 },
      { name: "Reis", referenceId: RICE, aiGrams: 180, finalGrams: 140 },
      { name: "Brokkoli", referenceId: BROCCOLI, aiGrams: 80, finalGrams: 160 },
      { name: "Hähnchen", referenceId: CHICKEN, aiGrams: 150, finalGrams: 155 },
      { name: "Hähnchen", referenceId: CHICKEN, aiGrams: 150, finalGrams: 145 },
    ]);
    expect(hints).toEqual([{ name: "Reis", ratio: 0.76, count: 2 }]);
  });

  it("schlägt passende gespeicherte Mahlzeiten vor", () => {
    const d = draftOf();
    const item = (name: string) => ({ foodId: null, name, amountG: 100, quantity: null, portionLabel: null, nutrients: { kcal: 1, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0 } });
    const meals = [
      { id: "a", name: "Mittag Standard", slot: null, items: [item("Reis, weiß, gekocht"), item("Hähnchenbrust, gebraten"), item("Brokkoli, gekocht")] },
      { id: "b", name: "Frühstück", slot: null, items: [item("Haferflocken"), item("Banane")] },
    ];
    expect(matchingSavedMeals(d, meals).map((m) => m.meal.id)).toEqual(["a"]);
  });
});
