"use client";

import Link from "next/link";
import { useActionState } from "react";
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

export function LoginForm({ linkError }: { linkError?: boolean }) {
  const [state, action, pending] = useActionState(signIn, null);
  return (
    <form action={action} className="space-y-4" noValidate>
      {linkError && !state ? <Notice tone="warning">Der Link ist ungültig oder abgelaufen. Bitte melde dich an oder fordere einen neuen an.</Notice> : null}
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

export function SignupForm() {
  const [state, action, pending] = useActionState(signUp, null);
  if (state?.message) return <Feedback state={state} />;
  return (
    <form action={action} className="space-y-4" noValidate>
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
      <Feedback state={state} />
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
