"use client";

import { clearLocalDiary } from "@/lib/nutrition/store";
import { clearLocalWorkoutData } from "@/lib/workout/store";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { deleteAccount, redeemPromo, type SimpleState } from "@/server/account-actions";

export function PromoForm() {
  const [state, action, pending] = useActionState<SimpleState, FormData>(redeemPromo, null);
  return (
    <form action={action} className="space-y-2">
      <div className="flex gap-2">
        <Input name="code" placeholder="Gutschein- oder Freischaltcode" aria-label="Gutscheincode" autoCapitalize="characters" className="uppercase" />
        <Button type="submit" variant="secondary" disabled={pending}>
          Einlösen
        </Button>
      </div>
      {state?.error ? <p className="text-sm text-danger">{state.error}</p> : null}
      {state?.message ? <p className="text-sm text-primary">{state.message}</p> : null}
    </form>
  );
}

export function DeleteAccountForm() {
  const [state, action, pending] = useActionState<SimpleState, FormData>(deleteAccount, null);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        const v = new FormData(e.currentTarget).get("confirm");
        if (v === "LÖSCHEN") {
          clearLocalWorkoutData();
          clearLocalDiary();
        }
      }}
      className="space-y-3"
    >
      <Notice tone="danger">Dein Konto und alle Daten (Pläne, Workouts, Ernährung, Gewicht) werden endgültig gelöscht. Exportiere vorher deine Daten, wenn du sie behalten möchtest.</Notice>
      <Input name="confirm" placeholder="Zur Bestätigung LÖSCHEN eingeben" aria-label="Bestätigung" autoComplete="off" />
      {state?.error ? <p className="text-sm text-danger">{state.error}</p> : null}
      <Button type="submit" variant="danger" disabled={pending}>
        Konto endgültig löschen
      </Button>
    </form>
  );
}
