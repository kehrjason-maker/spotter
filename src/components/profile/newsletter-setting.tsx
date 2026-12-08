"use client";

import { useState } from "react";
import { NEWSLETTER_CONSENT_TEXT } from "@/lib/domain/consent/newsletter";
import { setNewsletterConsent } from "@/server/newsletter-actions";

/** Newsletter-Einwilligung im Profil erteilen oder widerrufen. */
export function NewsletterSetting({ subscribed, since }: { subscribed: boolean; since: string | null }) {
  const [state, setState] = useState({ subscribed, since });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function update(granted: boolean) {
    const prev = state;
    setState({ subscribed: granted, since: granted ? new Date().toISOString() : null });
    setBusy(true);
    setMessage(null);
    const res = await setNewsletterConsent({ granted }).catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      setState(prev);
      setMessage("Speichern hat nicht geklappt. Bitte erneut versuchen.");
      return;
    }
    setState({ subscribed: res.subscribed, since: res.since });
    setMessage(granted ? "Angemeldet. Danke!" : "Abgemeldet. Du bekommst keinen Newsletter mehr.");
  }

  return (
    <div className="space-y-2 text-[15px]">
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          name="newsletter"
          className="mt-1 h-5 w-5 accent-[var(--primary)]"
          checked={state.subscribed}
          disabled={busy}
          onChange={(e) => update(e.target.checked)}
        />
        <span>{NEWSLETTER_CONSENT_TEXT}</span>
      </label>
      {state.subscribed && state.since ? (
        <p className="text-sm text-muted">Eingewilligt am {new Date(state.since).toLocaleDateString("de-DE")}.</p>
      ) : null}
      {message ? (
        <p className="text-sm text-muted" role="status">
          {message}
        </p>
      ) : null}
    </div>
  );
}
