"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { normalizeInviteCode } from "@/lib/domain/beta/invite";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { NEWSLETTER_CONSENT_TEXT } from "@/lib/domain/consent/newsletter";
import { requestPasswordReset, signIn, signUp, updatePassword, type FormState } from "@/server/auth-actions";

function Feedback({ state }: { state: FormState }) {
  if (!state) return null;
  if (state.error) return <Notice tone="danger">{state.error}</Notice>;
  if (state.message) return <Notice tone="success">{state.message}</Notice>;
  return null;
}

const LINK_NOTICES = {
  link: { tone: "warning", text: "Der Link ist ungültig oder abgelaufen. Bitte melde dich an oder fordere einen neuen an." },
  confirmed: { tone: "success", text: "Deine E-Mail-Adresse ist bestätigt. Melde dich jetzt mit deinem Passwort an." },
  "reset-device": {
    tone: "warning",
    text: "Öffne den Link zum Zurücksetzen bitte im selben Browser bzw. in derselben App, in der du ihn angefordert hast, oder fordere hier einen neuen an.",
  },
} as const;

export function LoginForm({ linkError }: { linkError?: keyof typeof LINK_NOTICES }) {
  const [state, action, pending] = useActionState(signIn, null);
  return (
    <form action={action} className="space-y-4" noValidate>
      {linkError && !state ? <Notice tone={LINK_NOTICES[linkError].tone}>{LINK_NOTICES[linkError].text}</Notice> : null}
      <Field label="E-Mail" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" required defaultValue={state?.email} />
      </Field>
      <Field label="Passwort" htmlFor="password">
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </Field>
      <Feedback state={state} />
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Anmelden …" : "Anmelden"}
      </Button>
      <p className="text-center text-sm">
        <Link href="/reset-password" className="text-muted underline-offset-4 hover:underline">
          Passwort vergessen?
        </Link>
      </p>
    </form>
  );
}

export function SignupForm({ inviteRequired }: { inviteRequired: boolean }) {
  const [state, action, pending] = useActionState(signUp, null);
  // Code aus dem Einladungslink (/signup?code=…) im Browser übernehmen.
  const [code, setCode] = useState("");
  useEffect(() => {
    const fromLink = normalizeInviteCode(new URLSearchParams(location.search).get("code"));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- einmalige Übernahme aus der URL
    if (fromLink) setCode(fromLink);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- nach Fehler die Eingabe wiederherstellen (Formular-Reset)
    if (state?.inviteCode) setCode(state.inviteCode);
  }, [state]);
  if (state?.message) return <Feedback state={state} />;
  return (
    <form action={action} className="space-y-4" noValidate>
      {inviteRequired ? (
        <Field label="Einladungscode" htmlFor="inviteCode" error={state?.fieldErrors?.inviteCode} hint="Spotter ist in einer geschlossenen Beta. Den Code findest du in deiner Einladung.">
          <Input
            id="inviteCode"
            name="inviteCode"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className="font-mono uppercase"
            placeholder="BETA-XXXX-XXXX-XXXX"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            aria-invalid={state?.fieldErrors?.inviteCode ? true : undefined}
            required
          />
        </Field>
      ) : (
        <input type="hidden" name="inviteCode" value={code} />
      )}
      <Field label="E-Mail" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" required defaultValue={state?.email} />
      </Field>
      <Field label="Passwort" htmlFor="password" hint="Mindestens 8 Zeichen.">
        <Input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required />
      </Field>
      <label className="flex items-start gap-3 text-sm text-muted">
        <input type="checkbox" name="acceptTerms" className="mt-0.5 h-5 w-5 accent-[var(--primary)]" required />
        <span>
          Ich akzeptiere die{" "}
          <Link href="/legal/terms" className="text-text underline underline-offset-4">
            Nutzungsbedingungen
          </Link>{" "}
          und habe die{" "}
          <Link href="/legal/privacy" className="text-text underline underline-offset-4">
            Datenschutzhinweise
          </Link>{" "}
          gelesen.
        </span>
      </label>
      {/* Freiwillig und nie vorausgewählt; Registrierung funktioniert ohne Häkchen. Bleibt nach einem Fehler so, wie gewählt. */}
      <label className="flex items-start gap-3 text-sm text-muted">
        <input type="checkbox" name="newsletter" className="mt-0.5 h-5 w-5 accent-[var(--primary)]" defaultChecked={state?.newsletter === true} />
        <span>
          {NEWSLETTER_CONSENT_TEXT}
        </span>
      </label>
      {state?.fieldErrors?.inviteCode ? null : <Feedback state={state} />}
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Konto wird erstellt …" : "Konto erstellen"}
      </Button>
    </form>
  );
}

export function ResetForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, null);
  return (
    <form action={action} className="space-y-4" noValidate>
      <Field label="E-Mail" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" required defaultValue={state?.email} />
      </Field>
      <Feedback state={state} />
      <Button type="submit" size="lg" disabled={pending}>
        Link anfordern
      </Button>
    </form>
  );
}

export function UpdatePasswordForm() {
  const [state, action, pending] = useActionState(updatePassword, null);
  return (
    <form action={action} className="space-y-4" noValidate>
      <Field label="Neues Passwort" htmlFor="password" hint="Mindestens 8 Zeichen.">
        <Input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required />
      </Field>
      <Feedback state={state} />
      <Button type="submit" size="lg" disabled={pending}>
        Passwort speichern
      </Button>
    </form>
  );
}
