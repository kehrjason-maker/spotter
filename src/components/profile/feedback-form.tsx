"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { sendBetaFeedback } from "@/server/feedback-actions";

const CATEGORIES: { id: "bug" | "annoying" | "missing_exercise" | "slow" | "unclear" | "idea"; label: string }[] = [
  { id: "bug", label: "Fehler" },
  { id: "annoying", label: "Nervt" },
  { id: "missing_exercise", label: "Übung fehlt" },
  { id: "slow", label: "Langsam" },
  { id: "unclear", label: "Unklar" },
  { id: "idea", label: "Idee" },
];

/** Schnelles Beta-Feedback: Kategorie antippen, ein Satz, senden. */
export function FeedbackForm() {
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]["id"]>("annoying");
  const [message, setMessage] = useState("");
  const [state, setState] = useState<{ kind: "idle" | "busy" | "sent" } | { kind: "error"; message: string }>({ kind: "idle" });
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setState({ kind: "busy" });
        try {
          const page = typeof document !== "undefined" ? document.referrer.replace(location.origin, "").slice(0, 200) || null : null;
          const res = await sendBetaFeedback({ category, message, page });
          if (!res.ok) return setState({ kind: "error", message: res.message ?? "Senden fehlgeschlagen." });
          setMessage("");
          setState({ kind: "sent" });
        } catch {
          setState({ kind: "error", message: "Keine Verbindung. Bitte später erneut senden." });
        }
      }}
    >
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Art des Feedbacks">
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={category === c.id}
            onClick={() => setCategory(c.id)}
            className={
              category === c.id
                ? "h-9 rounded-full border border-primary bg-primary-soft px-3 text-sm font-medium text-primary"
                : "h-9 rounded-full border border-border bg-surface-2 px-3 text-sm text-muted"
            }
          >
            {c.label}
          </button>
        ))}
      </div>
      <textarea
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        rows={3}
        maxLength={2000}
        aria-label="Feedback"
        placeholder="Was ist passiert oder was fehlt? Wo in der App?"
        className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-[16px] focus:border-primary focus:outline-none"
      />
      {state.kind === "error" ? <p className="text-sm text-danger">{state.message}</p> : null}
      {state.kind === "sent" ? <p className="text-sm text-primary">Danke! Gespeichert.</p> : null}
      <Button type="submit" size="sm" disabled={state.kind === "busy" || message.trim().length < 3}>
        {state.kind === "busy" ? "Wird gesendet …" : "Feedback senden"}
      </Button>
    </form>
  );
}
