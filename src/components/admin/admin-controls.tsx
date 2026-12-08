"use client";

import { Copy } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { createBetaInvites, setBetaInviteActive, setFeedbackStatus, updateBetaSettings } from "@/server/admin-actions";

export function BetaSettingsForm({ inviteRequired, maxMembers }: { inviteRequired: boolean; maxMembers: number | null }) {
  const [required, setRequired] = useState(inviteRequired);
  const [max, setMax] = useState(maxMembers === null ? "" : String(maxMembers));
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await updateBetaSettings({ inviteRequired: required, maxMembers: max.trim() === "" ? null : max });
          setMsg(res.ok ? "Gespeichert." : res.message);
        });
      }}
    >
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" className="mt-0.5 h-5 w-5 accent-[var(--primary)]" checked={required} onChange={(e) => setRequired(e.target.checked)} />
        <span>Registrierung nur mit Einladungscode</span>
      </label>
      <Field label="Höchstzahl Beta-Konten" htmlFor="max-members" hint="Leer = unbegrenzt. Zählt aktive Konten ohne Test-/Supportkonten.">
        <Input id="max-members" inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value)} />
      </Field>
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" variant="secondary" disabled={pending}>
          Speichern
        </Button>
        {msg ? <span className="text-sm text-muted">{msg}</span> : null}
      </div>
    </form>
  );
}

export function CreateInvitesForm({ siteUrl }: { siteUrl: string }) {
  const [count, setCount] = useState("5");
  const [maxUses, setMaxUses] = useState("1");
  const [validDays, setValidDays] = useState("60");
  const [note, setNote] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-3">
      <form
        className="grid grid-cols-3 gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const res = await createBetaInvites({ count, maxUses, validDays, note });
            if (res.ok) {
              setCodes(res.codes ?? []);
              setError(null);
            } else setError(res.message);
          });
        }}
      >
        <Field label="Anzahl" htmlFor="inv-count">
          <Input id="inv-count" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} />
        </Field>
        <Field label="Nutzungen je Code" htmlFor="inv-uses">
          <Input id="inv-uses" inputMode="numeric" value={maxUses} onChange={(e) => setMaxUses(e.target.value)} />
        </Field>
        <Field label="Gültig (Tage)" htmlFor="inv-days">
          <Input id="inv-days" inputMode="numeric" value={validDays} onChange={(e) => setValidDays(e.target.value)} />
        </Field>
        <div className="col-span-3">
          <Field label="Notiz" htmlFor="inv-note" optional hint="Zur Zuordnung, ohne Namen oder E-Mail-Adressen (z. B. „Studio-Gruppe“).">
            <Input id="inv-note" maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
        <div className="col-span-3">
          <Button type="submit" size="sm" disabled={pending}>
            {pending ? "Wird erstellt …" : "Codes erstellen"}
          </Button>
        </div>
      </form>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {codes?.length ? (
        <Notice tone="success">
          <p className="mb-2 font-medium">Neue Codes (Link öffnet die Registrierung mit Code):</p>
          <ul className="space-y-1 font-mono text-[13px]">
            {codes.map((c) => (
              <li key={c} className="flex items-center justify-between gap-2">
                <span className="break-all">{`${siteUrl}/signup?code=${c}`}</span>
                <button type="button" aria-label={`${c} kopieren`} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg hover:bg-surface-2" onClick={() => void navigator.clipboard?.writeText(`${siteUrl}/signup?code=${c}`)}>
                  <Copy className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        </Notice>
      ) : null}
    </div>
  );
}

export function InviteToggle({ code, active }: { code: string; active: boolean }) {
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} onClick={() => start(async () => void (await setBetaInviteActive(code, !active)))} className="h-9 rounded-lg px-2 text-sm text-muted hover:bg-surface-2 disabled:opacity-50">
      {active ? "Sperren" : "Aktivieren"}
    </button>
  );
}

const STATUS_LABELS = { new: "Neu", planned: "Geplant", done: "Erledigt", wontfix: "Wird nicht umgesetzt" } as const;

export function FeedbackStatusSelect({ id, status }: { id: string; status: keyof typeof STATUS_LABELS }) {
  const [value, setValue] = useState(status);
  const [pending, start] = useTransition();
  return (
    <Select
      aria-label="Status"
      className="h-9 w-auto text-sm"
      value={value}
      disabled={pending}
      onChange={(e) => {
        const next = e.target.value as keyof typeof STATUS_LABELS;
        setValue(next);
        start(async () => void (await setFeedbackStatus({ id, status: next })));
      }}
    >
      {Object.entries(STATUS_LABELS).map(([k, l]) => (
        <option key={k} value={k}>
          {l}
        </option>
      ))}
    </Select>
  );
}
