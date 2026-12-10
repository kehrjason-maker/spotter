"use client";

import { Check, CircleHelp, FileUp, Link2, ListPlus, KeyRound, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, SectionTitle } from "@/components/ui/card";
import { ChoiceList } from "@/components/ui/choice";
import { Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { CustomExerciseForm } from "@/components/training/custom-exercise-form";
import { ExercisePicker } from "@/components/workout/exercise-picker";
import { cn } from "@/lib/cn";
import { WEEKDAY_LONG_DE, formatNumberDe } from "@/lib/dates";
import { getExercise } from "@/lib/domain/exercises/catalog";
import { refreshCustomExercises, useCustomExercises } from "@/lib/workout/custom-exercises";
import { defaultPrescription, MANUAL_LIMITS, type ManualContext } from "@/lib/domain/training/manual";
import { importNotices } from "@/lib/domain/import/notices";
import { FILLED_LABELS_DE, summarizeDraft, type DraftExercise, type ImportDraft } from "@/lib/domain/import/draft";
import { IMPORT_LIMITS } from "@/lib/domain/import/types";
import { customPrefillFromImport, importedExerciseName } from "@/lib/domain/import/matching";
import { normalize } from "@/lib/domain/search/fuzzy";
import { applyProposals, OPTIMIZE_LABELS_DE, OPTIMIZE_MODES, optimizePlan, type OptimizeMode, type OptimizeProfile } from "@/lib/domain/import/optimize";
import { MUSCLE_LABELS_DE, PLANNED_MUSCLES } from "@/lib/domain/muscles";
import { groupLabels } from "@/lib/domain/training/supersets";
import { analyzeImport, hevyImport, hevyOverview, saveImport, type AnalyzeResult, type HevyOverview } from "@/server/import-actions";

type Tab = "link" | "text" | "file" | "hevy";
type Failure = Extract<AnalyzeResult, { ok: false }>;

export function ImportFlow({
  ctx,
  profile,
  activePlanName,
  initialShare,
}: {
  ctx: ManualContext;
  profile: OptimizeProfile | null;
  activePlanName: string | null;
  initialShare: string | null;
}) {
  useCustomExercises();
  const [tab, setTab] = useState<Tab>("link");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [meta, setMeta] = useState<{ contentHash: string; importId: string } | null>(null);
  const [draft, setDraft] = useState<ImportDraft | null>(null);
  const started = useRef(false);

  async function run(fn: () => Promise<AnalyzeResult>) {
    setBusy(true);
    setFailure(null);
    try {
      const res = await fn();
      if (res.ok) {
        setDraft(res.draft);
        setMeta({ contentHash: res.contentHash, importId: res.importId });
        window.scrollTo({ top: 0 });
      } else setFailure(res);
    } catch {
      setFailure({ ok: false, message: "Keine Verbindung. Bitte versuche es erneut." });
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (initialShare && !started.current) {
      started.current = true;
      void run(() => analyzeImport({ kind: "share", token: initialShare }));
    }
  }, [initialShare]);

  if (draft && meta)
    return (
      <Preview
        draft={draft}
        setDraft={setDraft}
        ctx={ctx}
        profile={profile}
        activePlanName={activePlanName}
        meta={meta}
        onBack={() => {
          setDraft(null);
          setMeta(null);
        }}
        onSaved={() => {
          // Seite bleibt im Hintergrund erhalten (Next.js): beim nächsten Öffnen wieder mit der Quellauswahl beginnen.
          setDraft(null);
          setMeta(null);
        }}
      />
    );

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Importweg" className="grid grid-cols-4 gap-1 rounded-xl bg-surface p-1">
        {(
          [
            ["link", "Link", Link2],
            ["text", "Text", ListPlus],
            ["file", "Datei", FileUp],
            ["hevy", "Hevy", KeyRound],
          ] as const
        ).map(([value, label, Icon]) => (
          <button
            key={value}
            role="tab"
            type="button"
            aria-selected={tab === value}
            onClick={() => {
              setTab(value);
              setFailure(null);
            }}
            className={cn("flex h-11 items-center justify-center gap-1.5 rounded-lg text-sm font-medium", tab === value ? "bg-primary-soft text-text" : "text-muted hover:text-text")}
          >
            <Icon className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>

      {initialShare && busy ? <Notice>Geteilter Plan wird geladen …</Notice> : null}
      {tab === "link" ? <LinkInput busy={busy} onSubmit={(url) => run(() => analyzeImport({ kind: "link", url }))} /> : null}
      {tab === "text" ? <TextInput busy={busy} onSubmit={(text) => run(() => analyzeImport({ kind: "text", text }))} /> : null}
      {tab === "file" ? <FileInput busy={busy} onSubmit={(name, content) => run(() => analyzeImport({ kind: "file", name, content }))} onError={(m) => setFailure({ ok: false, message: m })} /> : null}
      {tab === "hevy" ? <HevyInput busy={busy} setBusy={setBusy} onImport={(key, folder, ids) => run(() => hevyImport(key, folder, ids))} /> : null}

      {failure ? (
        <Notice tone="danger" className="space-y-2">
          <p role="alert">
            {failure.app ? <strong>{failure.app}: </strong> : null}
            {failure.message}
          </p>
          {failure.alternatives?.length ? (
            <div className="text-text">
              <p className="font-medium">So klappt es trotzdem:</p>
              <ul className="ml-4 list-disc">
                {failure.alternatives.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </Notice>
      ) : null}

      <Card>
        <SectionTitle>Was wird unterstützt?</SectionTitle>
        <ul className="space-y-1.5 text-[14px] text-muted">
          <li>
            <strong className="text-text">Alpha Progression:</strong> Freigabelink (Plan → Teilen → Link kopieren). Übernommen werden Name, Tage, Übungen, Sätze und Wiederholungen; Pausen, RIR und Notizen teilt die App nicht.
          </li>
          <li>
            <strong className="text-text">Hevy:</strong> mit eigenem API-Schlüssel (Hevy Pro) vollständig inkl. Pausen, Notizen, Supersätzen; ohne Pro: Seite des Freigabelinks kopieren und als Text einfügen oder Trainings-Export (CSV).
          </li>
          <li>
            <strong className="text-text">Strong:</strong> Trainings-Export (CSV). Freigabelinks öffnen nur die App und sind nicht lesbar.
          </li>
          <li>
            <strong className="text-text">Spotter:</strong> Freigabelinks anderer Spotter-Nutzer und Spotter-Plandateien (JSON).
          </li>
          <li>
            <strong className="text-text">Andere Apps (z. B. Boostcamp):</strong> Plan als Text einfügen oder als CSV hochladen.
          </li>
          <li>PDF und Screenshots werden derzeit nicht ausgelesen: Ohne zuverlässige Texterkennung würden Sätze und Wiederholungen geraten.</li>
        </ul>
      </Card>
    </div>
  );
}

function LinkInput({ busy, onSubmit }: { busy: boolean; onSubmit: (url: string) => void }) {
  const [url, setUrl] = useState("");
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (url.trim()) onSubmit(url.trim());
      }}
    >
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">Freigabelink einfügen</span>
        <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://alphaprogression.com/…" inputMode="url" autoComplete="off" maxLength={500} aria-label="Freigabelink" />
      </label>
      <div className="flex gap-2">
        <Button
          type="button"
          variant="secondary"
          onClick={async () => {
            try {
              const t = await navigator.clipboard.readText();
              if (t) setUrl(t.trim().slice(0, 500));
            } catch {
              /* Zwischenablage nicht erlaubt – Nutzer fügt selbst ein */
            }
          }}
        >
          Einfügen
        </Button>
        <Button type="submit" className="flex-1" disabled={busy || !url.trim()}>
          {busy ? "Wird gelesen …" : "Plan prüfen"}
        </Button>
      </div>
    </form>
  );
}

const TEXT_EXAMPLE = `Push (Montag)
Bankdrücken 4x6-8 RIR 2, Pause 3 min
Schrägbankdrücken Kurzhantel 3x8-12
A1. Seitheben 3x12-15
A2. Trizepsdrücken am Kabel 3x10-12

Pull (Donnerstag)
Klimmzüge 3x6-10 @ RPE 8
Rudern am Kabelzug 3x10-12`;

function TextInput({ busy, onSubmit }: { busy: boolean; onSubmit: (text: string) => void }) {
  const [text, setText] = useState("");
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) onSubmit(text);
      }}
    >
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">Trainingsplan als Text</span>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={IMPORT_LIMITS.maxTextChars}
          rows={10}
          placeholder={TEXT_EXAMPLE}
          aria-label="Trainingsplan als Text"
          className="w-full rounded-xl border border-border bg-surface-2 p-3 text-[15px] leading-relaxed placeholder:text-muted focus:border-primary focus:outline-none"
        />
      </label>
      <p className="text-[13px] text-muted">Eine Übung pro Zeile. Tage als Überschrift (z. B. „Push“, „Tag 1“, „Montag“). Supersätze mit A1/A2. Kopierte Seiten aus Hevy oder Alpha Progression funktionieren auch.</p>
      <Button type="submit" className="w-full" disabled={busy || !text.trim()}>
        {busy ? "Wird gelesen …" : "Plan prüfen"}
      </Button>
    </form>
  );
}

function FileInput({ busy, onSubmit, onError }: { busy: boolean; onSubmit: (name: string, content: string) => void; onError: (m: string) => void }) {
  return (
    <div className="space-y-3">
      <label className={cn("flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-border bg-surface px-4 py-8 text-center", busy && "opacity-50")}>
        <FileUp className="h-6 w-6 text-primary" />
        <span className="text-[15px] font-medium">{busy ? "Wird gelesen …" : "CSV-, JSON- oder TXT-Datei wählen"}</span>
        <span className="text-[13px] text-muted">Max. 512 KB. z. B. Hevy- oder Strong-Export, Spotter-Plandatei, eigene Tabelle</span>
        <input
          type="file"
          accept=".csv,.tsv,.json,.txt,.md,text/csv,application/json,text/plain"
          className="sr-only"
          disabled={busy}
          aria-label="Datei auswählen"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            if (f.size > IMPORT_LIMITS.maxFileBytes) return onError("Die Datei ist zu groß (max. 512 KB).");
            if (/\.(pdf|png|jpe?g|heic|webp)$/i.test(f.name)) return onError("PDFs und Bilder werden derzeit nicht ausgelesen. Kopiere den Text des Plans und füge ihn unter „Text“ ein.");
            onSubmit(f.name, await f.text());
          }}
        />
      </label>
      <details className="rounded-xl bg-surface p-3 text-[13px] text-muted">
        <summary className="cursor-pointer text-text">Aufbau einer eigenen CSV-Tabelle</summary>
        <p className="mt-2">Erste Zeile mit Spaltennamen, z. B.:</p>
        <pre className="mt-1 overflow-x-auto rounded bg-surface-2 p-2 text-[12px]">Tag;Übung;Sätze;Wdh;RIR;Pause;Notiz;Supersatz{"\n"}Push;Bankdrücken;3;6-8;2;180;;{"\n"}Push;Seitheben;3;12-15;1;60;;1</pre>
      </details>
    </div>
  );
}

function HevyInput({ busy, setBusy, onImport }: { busy: boolean; setBusy: (b: boolean) => void; onImport: (key: string, folder: string | null, ids: string[]) => void }) {
  const [key, setKey] = useState("");
  const [overview, setOverview] = useState<HevyOverview | null>(null);
  const [picked, setPicked] = useState<{ folder: string | null; ids: string[] } | null>(null);
  return (
    <div className="space-y-3">
      <Notice>
        Nur mit <strong>Hevy Pro</strong>: Schlüssel unter hevy.com → Einstellungen → Developer erstellen. Spotter nutzt ihn nur für diesen Abruf über die offizielle Hevy-Schnittstelle und speichert ihn nicht.
      </Notice>
      <form
        className="flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            setOverview(await hevyOverview(key));
          } catch {
            setOverview({ ok: false, message: "Keine Verbindung." });
          } finally {
            setBusy(false);
          }
        }}
      >
        <Input value={key} onChange={(e) => setKey(e.target.value)} placeholder="Hevy-API-Schlüssel" aria-label="Hevy-API-Schlüssel" autoComplete="off" type="password" maxLength={100} />
        <Button type="submit" disabled={busy || key.trim().length < 10}>
          Laden
        </Button>
      </form>
      {overview && !overview.ok ? <Notice tone="danger">{overview.message}</Notice> : null}
      {overview?.ok ? (
        overview.folders.length === 0 ? (
          <Notice>In deinem Hevy-Konto sind keine Routinen gespeichert.</Notice>
        ) : (
          <div className="space-y-2">
            <p className="text-sm font-medium">Ordner bzw. Routinen wählen (je Routine ein Trainingstag, max. 7)</p>
            {overview.folders.map((f) => {
              const ids = f.routines.map((r) => r.id).slice(0, MANUAL_LIMITS.maxDays);
              const selected = picked?.folder === (f.id === null ? null : f.title) && picked.ids.join() === ids.join();
              return (
                <button
                  key={`${f.id}`}
                  type="button"
                  onClick={() => setPicked({ folder: f.id === null ? null : f.title, ids })}
                  className={cn("w-full rounded-xl border px-4 py-3 text-left", selected ? "border-primary bg-primary-soft" : "border-border bg-surface")}
                >
                  <span className="block text-[15px] font-medium">{f.title}</span>
                  <span className="block text-[13px] text-muted">{f.routines.map((r) => r.title).join(" · ")}</span>
                  {f.routines.length > MANUAL_LIMITS.maxDays ? <span className="block text-[13px] text-warning">Nur die ersten {MANUAL_LIMITS.maxDays} Routinen werden übernommen.</span> : null}
                </button>
              );
            })}
            <Button className="w-full" disabled={busy || !picked} onClick={() => picked && onImport(key, picked.folder, picked.ids)}>
              {busy ? "Wird geladen …" : "Plan prüfen"}
            </Button>
          </div>
        )
      ) : null}
    </div>
  );
}

// ───────────── Vorschau ─────────────

function fmtRir(v: number | null) {
  return v === null ? "RIR ?" : `RIR ${formatNumberDe(v, Number.isInteger(v) ? 0 : 1)}`;
}

function Preview({
  draft,
  setDraft,
  ctx,
  profile,
  activePlanName,
  meta,
  onBack,
  onSaved,
}: {
  draft: ImportDraft;
  setDraft: (fn: (d: ImportDraft | null) => ImportDraft | null) => void;
  ctx: ManualContext;
  profile: OptimizeProfile | null;
  activePlanName: string | null;
  meta: { contentHash: string; importId: string };
  onBack: () => void;
  onSaved: () => void;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<string | null>(null);
  const [mode, setMode] = useState<OptimizeMode>("original");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [applied, setApplied] = useState<string[]>([]);
  /** Gewählte Aktion merken: „Trotzdem erneut importieren“ wiederholt sie. */
  const [lastActivate, setLastActivate] = useState(true);
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<{ name: string; createdAt: string } | null>(null);

  const summary = useMemo(() => summarizeDraft(draft, ctx), [draft, ctx]);
  const result = useMemo(() => (profile ? optimizePlan(draft.days, mode, profile) : { proposals: [], findings: [] }), [draft.days, mode, profile]);
  // Gleiche Namen in anderer Schreibweise werden zu einer Übung: überall denselben Namen zeigen
  const newNames = useMemo(() => new Map(summary.newCustom.map((n) => [normalize(n), n])), [summary.newCustom]);
  const notices = useMemo(() => importNotices(summary.issues), [summary.issues]);
  const errors = notices.errors;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- neue Vorschläge: alle vorausgewählt, Übernahme erst per Knopf
    setSelected(new Set(result.proposals.map((p) => p.id)));
  }, [result]);

  const update = (key: string, fn: (e: DraftExercise) => DraftExercise) =>
    setDraft((d) => (d ? { ...d, days: d.days.map((day) => ({ ...day, exercises: day.exercises.map((e) => (e.key === key ? fn(e) : e)) })) } : d));
  const editingEx = editing ? draft.days.flatMap((d) => d.exercises).find((e) => e.key === editing) ?? null : null;

  async function save(activate: boolean, force = false) {
    // Mehrfaches Tippen: nur ein Speichervorgang (zusätzlich ist der Import serverseitig über die Import-ID idempotent).
    if (inFlight.current) return;
    inFlight.current = true;
    setLastActivate(activate);
    setBusy(true);
    setError(null);
    try {
      const res = await saveImport({
        importId: meta.importId,
        contentHash: meta.contentHash,
        source: draft.source,
        name: draft.name,
        activate,
        force,
        changeNote: applied.length ? `Von Spotter angepasst (vom Nutzer bestätigt): ${applied.join("; ")}` : null,
        days: draft.days.map((d) => ({
          name: d.name,
          weekday: d.weekday,
          exercises: d.exercises.map((e) => ({
            exerciseId: e.exerciseId,
            sourceName: e.sourceName,
            removed: e.removed,
            sets: e.sets,
            repMin: e.repMin,
            repMax: e.repMax,
            targetRir: e.targetRir,
            restSeconds: e.restSeconds,
            warmupSets: e.warmupSets,
            supersetGroup: e.supersetGroup,
            notes: e.notes,
            startWeightKg: e.startWeightKg,
            setStyle: e.setStyle,
          })),
        })),
      });
      if (res.ok) {
        // Beim Import neu angelegte eigene Übungen sofort in Suche und Training verfügbar machen
        if (summary.unresolved) await refreshCustomExercises();
        // Direkt dorthin, wo der Plan wirkt: aktiviert → Training (mit Startknopf), sonst die Planseite mit „Aktivieren“.
        router.push(res.activated ? "/training?updated=imported" : `/training/plans/${res.planId}?saved=import`);
        onSaved();
        return;
      } else if ("duplicate" in res) setDuplicate({ name: res.duplicate.name, createdAt: res.duplicate.createdAt });
      else setError(res.message);
    } catch {
      setError("Keine Verbindung. Bitte versuche es erneut.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className="text-sm text-muted hover:text-text">
        ← Andere Quelle wählen
      </button>

      <Card className="space-y-3" aria-label="Importübersicht">
        <p className="text-sm text-muted">Erkannte Quelle: {draft.sourceLabel}</p>
        <label className="block">
          <span className="mb-1 block text-[13px] text-muted">Name des Plans</span>
          <Input value={draft.name} maxLength={80} onChange={(e) => setDraft((d) => (d ? { ...d, name: e.target.value } : d))} aria-label="Name des Plans" />
        </label>
        <dl className="grid grid-cols-3 gap-2 text-center">
          <Stat label="Trainingstage" value={summary.days} />
          <Stat label="Übungen" value={summary.exercises} />
          <Stat label="Sätze/Woche" value={summary.weeklySets} />
        </dl>
        <div className="flex flex-wrap gap-2 text-[13px]">
          <span className="rounded-full bg-primary-soft px-2.5 py-1">
            <Check className="mr-1 inline h-3.5 w-3.5 text-primary" />
            {summary.matched} sicher zugeordnet
          </span>
          {summary.uncertain ? (
            <span className="rounded-full bg-warning-soft px-2.5 py-1">
              <CircleHelp className="mr-1 inline h-3.5 w-3.5 text-warning" />
              {summary.uncertain} bitte prüfen
            </span>
          ) : null}
          {summary.newCustom.length ? (
            <span className="rounded-full bg-surface-2 px-2.5 py-1">
              <ListPlus className="mr-1 inline h-3.5 w-3.5 text-primary" />
              {summary.newCustom.length === 1 ? "1 neue eigene Übung" : `${summary.newCustom.length} neue eigene Übungen`}
            </span>
          ) : null}
          {summary.removed ? <span className="rounded-full bg-surface-2 px-2.5 py-1 text-muted">{summary.removed} entfernt</span> : null}
        </div>
        {draft.missing.length ? (
          <details className="text-[13px] text-muted">
            <summary className="cursor-pointer select-none font-medium">Was Spotter ergänzt hat ({draft.missing.length})</summary>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              {draft.missing.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </details>
        ) : null}
        {draft.notes.map((n) => (
          <Notice key={n}>{n}</Notice>
        ))}
        {summary.newCustom.length ? (
          <p className="text-[13px] text-muted">
            {summary.newCustom.length === 1 ? "Eine Übung gibt" : `${summary.newCustom.length} Übungen gibt`} es in Spotter noch nicht. Spotter legt sie beim Speichern als eigene Übung an,
            mit Zielmuskeln einer ähnlichen Übung (sonst ergänzt du sie später). Dauer und Wochenvolumen enthalten sie erst nach dem Speichern. Antippen, um stattdessen eine Spotter-Übung zu wählen.
          </p>
        ) : null}
      </Card>

      {draft.days.map((day, di) => {
        const active = day.exercises.filter((e) => !e.removed);
        const groupLabelList = groupLabels(active);
        const labels = new Map(active.map((e, i) => [e.key, groupLabelList[i]]));
        return (
          <Card key={day.key} aria-label={`Trainingstag ${day.name}`}>
            <div className="mb-3 grid grid-cols-[1fr_auto] gap-2">
              <Input
                value={day.name}
                maxLength={40}
                aria-label={`Name von Tag ${di + 1}`}
                onChange={(e) => setDraft((d) => (d ? { ...d, days: d.days.map((x) => (x.key === day.key ? { ...x, name: e.target.value } : x)) } : d))}
              />
              <span className="self-center text-sm text-muted tabular">{summary.estimatedMinutes[di] ? `ca. ${Math.round(summary.estimatedMinutes[di] / 5) * 5} min` : ""}</span>
              <Select
                className="col-span-2"
                aria-label={`Wochentag von ${day.name}`}
                value={day.weekday ?? ""}
                onChange={(e) => setDraft((d) => (d ? { ...d, days: d.days.map((x) => (x.key === day.key ? { ...x, weekday: e.target.value === "" ? null : Number(e.target.value) } : x)) } : d))}
              >
                <option value="">Flexibel (kein fester Wochentag)</option>
                {WEEKDAY_LONG_DE.map((w, i) => (
                  <option key={w} value={i} disabled={draft.days.some((x) => x.key !== day.key && x.weekday === i)}>
                    {w}
                  </option>
                ))}
              </Select>
            </div>
            <ol className="space-y-2">
              {day.exercises.map((e) => {
                const info = e.exerciseId ? getExercise(e.exerciseId) : null;
                const sure = e.exerciseId && e.match.exerciseId === e.exerciseId && e.match.confidence === "high";
                const newName = e.exerciseId ? null : (newNames.get(normalize(importedExerciseName(e.sourceName))) ?? importedExerciseName(e.sourceName));
                const ss = labels.get(e.key);
                return (
                  <li key={e.key}>
                    <button
                      type="button"
                      onClick={() => setEditing(e.key)}
                      aria-label={`${info?.nameDe ?? e.sourceName} bearbeiten`}
                      className={cn("w-full rounded-xl p-3 text-left", e.removed ? "bg-surface-2 opacity-50" : sure || !e.exerciseId ? "bg-surface-2" : "bg-warning-soft")}
                    >
                      <span className="flex items-start gap-2">
                        {e.removed ? (
                          <Trash2 className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
                        ) : !e.exerciseId ? (
                          <ListPlus className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                        ) : sure ? (
                          <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                        ) : (
                          <CircleHelp className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block text-[15px] font-medium">
                            {ss ? <span className="mr-1.5 rounded bg-primary-soft px-1 text-[12px] text-primary">{ss}</span> : null}
                            {e.removed ? <s>{info?.nameDe ?? e.sourceName}</s> : (info?.nameDe ?? newName)}
                          </span>
                          {newName && !e.removed ? <span className="block text-[12px] text-primary">Neue eigene Übung</span> : null}
                          {info ? (info.nameDe !== e.sourceName ? <span className="block truncate text-[12px] text-muted">Quelle: {e.sourceName}</span> : null) : newName !== e.sourceName ? <span className="block truncate text-[12px] text-muted">Quelle: {e.sourceName}</span> : null}
                          {!e.removed ? (
                            <span className="mt-0.5 block text-[13px] text-muted tabular">
                              <Val filled={e.filled.includes("sets")}>{e.sets}</Val> ×{" "}
                              <Val filled={e.filled.includes("reps")}>{e.repMin === e.repMax ? e.repMin : `${e.repMin}–${e.repMax}`}</Val> · {fmtRir(e.targetRir)} ·{" "}
                              <Val filled={e.filled.includes("rest")}>{e.restSeconds} s</Val>
                              {e.warmupSets ? ` · ${e.warmupSets} Aufwärmsätze` : ""}
                            </span>
                          ) : null}
                          {e.filled.length && !e.removed ? <span className="block text-[12px] text-muted">ergänzt durch Spotter: {e.filled.map((f) => FILLED_LABELS_DE[f]).join(", ")}</span> : null}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </Card>
        );
      })}

      {profile ? (
        <Card className="space-y-3">
          <SectionTitle>Optional: durch Spotter anpassen</SectionTitle>
          <ChoiceList
            name="Anpassung"
            options={OPTIMIZE_MODES.map((m) => ({ value: m, label: OPTIMIZE_LABELS_DE[m].title, description: OPTIMIZE_LABELS_DE[m].text }))}
            value={[mode]}
            onChange={(v) => setMode(v[0] ?? "original")}
          />
          {mode !== "original" ? (
            <div className="space-y-2">
              {result.findings.map((f) => (
                <Notice key={f.text} tone={f.tone === "warning" ? "warning" : "neutral"}>
                  {f.text}
                </Notice>
              ))}
              {result.proposals.length ? (
                <>
                  <p className="text-sm font-medium">Vorgeschlagene Änderungen</p>
                  <ul className="space-y-2">
                    {result.proposals.map((p) => {
                      const ex = draft.days.flatMap((d) => d.exercises).find((e) => e.key === p.exerciseKey);
                      const name = ex?.exerciseId ? getExercise(ex.exerciseId)?.nameDe : ex?.sourceName;
                      return (
                        <li key={p.id}>
                          <label className="flex gap-3 rounded-xl bg-surface-2 p-3">
                            <input
                              type="checkbox"
                              className="mt-1 h-4 w-4 accent-[var(--primary)]"
                              checked={selected.has(p.id)}
                              onChange={(e) =>
                                setSelected((s) => {
                                  const n = new Set(s);
                                  if (e.target.checked) n.add(p.id);
                                  else n.delete(p.id);
                                  return n;
                                })
                              }
                            />
                            <span className="text-[14px]">
                              <span className="block font-medium">
                                {name}: {p.from} → {p.to}
                              </span>
                              <span className="block text-[13px] text-muted">{p.reason}</span>
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                  <Button
                    variant="secondary"
                    className="w-full"
                    disabled={selected.size === 0}
                    onClick={() => {
                      const chosen = result.proposals.filter((p) => selected.has(p.id));
                      setDraft((d) => (d ? { ...d, days: applyProposals(d.days, chosen) } : d));
                      setApplied((a) => [...a, ...chosen.map((p) => `${p.from} → ${p.to}`)].slice(0, 30));
                      setMode("original");
                    }}
                  >
                    {selected.size} Änderung(en) übernehmen
                  </Button>
                </>
              ) : mode !== "analyze" ? (
                <p className="text-sm text-muted">Keine Änderungen vorgeschlagen.</p>
              ) : null}
              {mode === "analyze" ? (
                <ul className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                  {summary.volume
                    .filter((v) => PLANNED_MUSCLES.includes(v.muscle))
                    .map((v) => (
                      <li key={v.muscle} className="flex justify-between">
                        <span className={cn(v.effectiveSets === 0 && "text-muted")}>{MUSCLE_LABELS_DE[v.muscle]}</span>
                        <span className="tabular text-muted">
                          {formatNumberDe(v.effectiveSets, Number.isInteger(v.effectiveSets) ? 0 : 1)} · {v.frequency}×
                        </span>
                      </li>
                    ))}
                </ul>
              ) : null}
            </div>
          ) : null}
          {applied.length ? <Notice tone="success">{applied.length} Anpassung(en) übernommen. Sie sind bei den Übungen vermerkt.</Notice> : null}
        </Card>
      ) : null}

      <Card className="space-y-3" aria-label="Speichern">
        <SectionTitle>Speichern</SectionTitle>
        {errors.length ? (
          <ul className="space-y-2">
            {errors.map((m) => (
              <li key={m}>
                <Notice tone="danger">{m}</Notice>
              </li>
            ))}
          </ul>
        ) : null}
        {notices.health.length ? (
          <section aria-label="Gesundheitliche Einschränkungen">
            <Notice tone="warning" className="space-y-1.5">
              <p className="font-semibold">Deine gesundheitlichen Angaben</p>
              <ul className="list-disc space-y-0.5 pl-5">
                {notices.health.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
              <p>Die Übungen bleiben wie im Original. Wähle eine Belastung, die sich gut anfühlt, oder tausche die Übung (antippen). Bei Schmerzen abbrechen.</p>
            </Notice>
          </section>
        ) : null}
        {notices.equipment.length ? (
          <section aria-label="Ausstattung">
            <Notice tone="warning" className="space-y-1.5">
              <ul className="list-disc space-y-0.5 pl-5">
                {notices.equipment.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
              <p>Speichern geht trotzdem. Stimmen deine Angaben nicht, passe sie im Profil an.</p>
            </Notice>
          </section>
        ) : null}
        {ctx.equipmentAssumed ? (
          <p className="text-[13px] text-muted">
            Fitnessstudio: Welche Geräte dein Studio genau hat, weiß Spotter nicht. Der Plan wird originalgetreu übernommen; fehlt ein Gerät, tauschst du die Übung im Training.
          </p>
        ) : null}
        {notices.other.length ? (
          <details className="text-[13px] text-muted">
            <summary className="cursor-pointer select-none font-medium">Weitere Hinweise ({notices.other.length})</summary>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              {notices.other.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </details>
        ) : null}
        {duplicate ? (
          <Notice tone="warning" className="space-y-2">
            <p>
              Diesen Plan hast du bereits am {new Date(duplicate.createdAt).toLocaleDateString("de-DE")} importiert („{duplicate.name}“).
            </p>
            <div className="flex flex-wrap gap-2">
              <ButtonLink href="/training/plans" variant="secondary" size="sm">
                Zu meinen Plänen
              </ButtonLink>
              <Button size="sm" onClick={() => save(lastActivate, true)} disabled={busy}>
                Trotzdem erneut importieren
              </Button>
            </div>
          </Notice>
        ) : null}
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <div className="space-y-2">
          <Button size="lg" className="w-full" disabled={busy || errors.length > 0} onClick={() => save(true)}>
            {busy && lastActivate ? "Wird gespeichert …" : "Speichern und aktivieren"}
          </Button>
          <p className="text-[13px] text-muted">
            {activePlanName
              ? `Wird sofort dein aktiver Plan, auch auf „Heute“. „${activePlanName}“ bleibt mit allen Trainings unter „Meine Pläne“ erhalten.`
              : "Wird sofort dein aktiver Plan, auch auf „Heute“."}
          </p>
          {activePlanName ? (
            <Button variant="secondary" className="w-full" disabled={busy || errors.length > 0} onClick={() => save(false)}>
              {busy && !lastActivate ? "Wird gespeichert …" : "Nur speichern"}
            </Button>
          ) : null}
        </div>
      </Card>

      <ExerciseSheet
        exercise={editingEx}
        onClose={() => setEditing(null)}
        onChange={(fn) => editingEx && update(editingEx.key, fn)}
        onChangeSame={(fn) =>
          editingEx &&
          setDraft((d) =>
            d
              ? {
                  ...d,
                  days: d.days.map((day) => ({
                    ...day,
                    exercises: day.exercises.map((x) => (x.key === editingEx.key || (x.sourceName === editingEx.sourceName && !x.exerciseId && !x.removed) ? fn(x) : x)),
                  })),
                }
              : d,
          )
        }
      />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-surface-2 py-2">
      <dt className="text-[12px] text-muted">{label}</dt>
      <dd className="text-xl font-semibold tabular">{value}</dd>
    </div>
  );
}

function Val({ filled, children }: { filled: boolean; children: React.ReactNode }) {
  return filled ? (
    <span className="underline decoration-dotted underline-offset-2" title="Von Spotter ergänzt">
      {children}
    </span>
  ) : (
    <>{children}</>
  );
}

function ExerciseSheet({
  exercise: e,
  onClose,
  onChange,
  onChangeSame,
}: {
  exercise: DraftExercise | null;
  onClose: () => void;
  onChange: (fn: (e: DraftExercise) => DraftExercise) => void;
  /** Wie onChange, gilt aber auch für alle noch nicht zugeordneten Übungen mit demselben Namen in der Quelle. */
  onChangeSame: (fn: (e: DraftExercise) => DraftExercise) => void;
}) {
  const [picker, setPicker] = useState(false);
  const [creating, setCreating] = useState(false);
  const prefill = useMemo(() => (e ? customPrefillFromImport(e.sourceName, e.match.candidates) : null), [e]);
  const choose = (id: string) =>
    onChangeSame((x) => {
      // Von Spotter ergänzte Werte an die neue Übung anpassen; Werte aus der Quelle bleiben
      const base = defaultPrescription(id);
      return {
        ...x,
        exerciseId: id,
        // Eigene Wahl gilt als geprüft (kein „bitte prüfen“ mehr); Vorschläge bleiben zum Umentscheiden
        match: { ...x.match, status: "matched", exerciseId: id, confidence: "high", reason: "Von dir gewählt" },
        removed: false,
        sets: x.filled.includes("sets") ? base.sets : x.sets,
        repMin: x.filled.includes("reps") ? base.repMin : x.repMin,
        repMax: x.filled.includes("reps") ? base.repMax : x.repMax,
        restSeconds: x.filled.includes("rest") ? base.restSeconds : x.restSeconds,
      };
    });
  return (
    <>
      {/* Beim Wechsel zu Suche oder Anlegen schließt sich dieses Sheet; das darf die Bearbeitung nicht beenden. */}
      <Sheet open={e !== null && !picker && !creating} onClose={() => !picker && !creating && onClose()} title="Übung prüfen">
        {e ? (
          <div className="space-y-4">
            <div>
              <p className="text-[13px] text-muted">In der Quelle</p>
              <p className="text-[15px] font-medium">{e.sourceName}</p>
              <p className="mt-1 text-[13px] text-muted">
                {e.exerciseId ? e.match.reason : "Keine passende Spotter-Übung gefunden. Ohne Auswahl legt Spotter sie beim Speichern als eigene Übung an."}
              </p>
            </div>
            <div>
              <p className="mb-1.5 text-sm font-medium">Spotter-Übung</p>
              <div className="space-y-1.5">
                {e.match.candidates.slice(0, 4).map((c) => {
                  const ex = getExercise(c.exerciseId);
                  if (!ex) return null;
                  return (
                    <button
                      key={c.exerciseId}
                      type="button"
                      onClick={() => choose(c.exerciseId)}
                      className={cn("block w-full rounded-xl border px-3 py-2 text-left", e.exerciseId === c.exerciseId ? "border-primary bg-primary-soft" : "border-border")}
                    >
                      <span className="block text-[15px]">{ex.nameDe}</span>
                      {c.conflict ? <span className="block text-[12px] text-warning">{c.conflict}</span> : null}
                    </button>
                  );
                })}
                <Button variant="secondary" size="sm" onClick={() => setPicker(true)}>
                  Andere Übung suchen
                </Button>
              </div>
              <Button variant={e.exerciseId ? "ghost" : "secondary"} size="sm" className="mt-1.5 w-full" onClick={() => setCreating(true)}>
                <ListPlus className="h-4 w-4" /> Als eigene Übung anlegen
              </Button>
              <p className="mt-1 text-[12px] text-muted">
                {e.exerciseId ? "Name, Ausstattung und Zielmuskeln sind vorausgefüllt; gilt für alle Tage mit dieser Übung." : "Jetzt anlegen, um Zielmuskeln und Ausstattung selbst festzulegen; gilt für alle Tage mit dieser Übung."}
              </p>
            </div>
            {!e.removed ? (
              <div className="grid grid-cols-5 gap-2">
                <NumField label="Sätze" value={e.sets} min={1} max={MANUAL_LIMITS.maxSets} onChange={(v) => onChange((x) => ({ ...x, sets: v, filled: x.filled.filter((f) => f !== "sets") }))} />
                <NumField label="Wdh. von" value={e.repMin} min={1} max={MANUAL_LIMITS.maxReps} onChange={(v) => onChange((x) => ({ ...x, repMin: v, repMax: Math.max(v, x.repMax), filled: x.filled.filter((f) => f !== "reps") }))} />
                <NumField label="bis" value={e.repMax} min={1} max={MANUAL_LIMITS.maxReps} onChange={(v) => onChange((x) => ({ ...x, repMax: v, filled: x.filled.filter((f) => f !== "reps") }))} />
                <NumField label="RIR" value={e.targetRir} min={0} max={5} allowEmpty decimal onChange={(v) => onChange((x) => ({ ...x, targetRir: v }))} />
                <NumField label="Pause s" value={e.restSeconds} min={0} max={600} onChange={(v) => onChange((x) => ({ ...x, restSeconds: v, filled: x.filled.filter((f) => f !== "rest") }))} />
              </div>
            ) : null}
            {e.filled.length ? <p className="text-[12px] text-muted">Unterstrichene Werte hat Spotter ergänzt, weil die Quelle sie nicht enthielt.</p> : null}
            {e.info.length ? (
              <ul className="list-disc pl-5 text-[13px] text-muted">
                {e.info.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            ) : null}
            {!e.removed ? (
              <label className="block">
                <span className="mb-1 block text-sm font-medium">Notiz</span>
                <textarea
                  value={e.notes ?? ""}
                  maxLength={IMPORT_LIMITS.maxNoteChars}
                  rows={2}
                  onChange={(ev) => onChange((x) => ({ ...x, notes: ev.target.value || null }))}
                  className="w-full rounded-xl border border-border bg-surface-2 p-2 text-[15px] focus:border-primary focus:outline-none"
                />
              </label>
            ) : null}
            <div className="flex gap-2">
              <Button variant={e.removed ? "secondary" : "danger"} className="flex-1" onClick={() => onChange((x) => ({ ...x, removed: !x.removed }))}>
                {e.removed ? (
                  <>
                    <RotateCcw className="h-4 w-4" /> Wiederherstellen
                  </>
                ) : (
                  <>
                    <Trash2 className="h-4 w-4" /> Aus Import entfernen
                  </>
                )}
              </Button>
              <Button className="flex-1" onClick={onClose}>
                Fertig
              </Button>
            </div>
          </div>
        ) : null}
      </Sheet>
      <Sheet open={creating && e !== null} onClose={() => setCreating(false)} title="Eigene Übung anlegen">
        {creating && prefill ? (
          <CustomExerciseForm
            initialName={prefill.nameDe}
            initial={prefill}
            onCancel={() => setCreating(false)}
            onSaved={(id) => {
              choose(id);
              setCreating(false);
              onClose();
            }}
          />
        ) : null}
      </Sheet>
      <ExercisePicker
        open={picker}
        onClose={() => setPicker(false)}
        title="Übung wählen"
        onPick={(id) => {
          choose(id);
          setPicker(false);
        }}
      />
    </>
  );
}

function NumField({
  label,
  value,
  min,
  max,
  onChange,
  allowEmpty,
  decimal,
}: {
  label: string;
  value: number | null;
  min: number;
  max: number;
  onChange: (v: number) => void;
  allowEmpty?: boolean;
  decimal?: boolean;
}) {
  const [text, setText] = useState<string | null>(null);
  return (
    <label className="block">
      <span className="mb-1 block text-[12px] text-muted">{label}</span>
      <input
        aria-label={label}
        inputMode={decimal ? "decimal" : "numeric"}
        value={text ?? (value === null ? "" : String(value).replace(".", ","))}
        placeholder={allowEmpty ? "?" : undefined}
        onFocus={() => setText(value === null ? "" : String(value).replace(".", ","))}
        onChange={(e) => {
          setText(e.target.value);
          const n = Number(e.target.value.replace(",", "."));
          if (e.target.value.trim() !== "" && Number.isFinite(n)) onChange(Math.min(max, Math.max(min, decimal ? Math.round(n * 2) / 2 : Math.round(n))));
        }}
        onBlur={() => setText(null)}
        className="h-10 w-full rounded-lg border border-border bg-surface px-1 text-center text-[16px] tabular focus:border-primary focus:outline-none"
      />
    </label>
  );
}

