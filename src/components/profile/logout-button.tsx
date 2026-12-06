"use client";

import { LogOut } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { useWorkoutStore } from "@/components/workout/use-workout";
import { clearLocalWorkoutData, syncNow } from "@/lib/workout/store";
import { signOut } from "@/server/auth-actions";

/**
 * Abmelden löscht lokale Trainingsdaten (geteilte Geräte). Sind noch Daten nicht
 * übertragen, wird zuerst gewarnt, damit kein Training verloren geht.
 */
export function LogoutButton() {
  const { active, outbox } = useWorkoutStore();
  const [confirm, setConfirm] = useState(false);
  const unsynced = Boolean(active) || outbox.length > 0;
  return (
    <form
      action={signOut}
      onSubmit={async (e) => {
        if (unsynced && !confirm) {
          e.preventDefault();
          await syncNow();
          setConfirm(true);
          return;
        }
        clearLocalWorkoutData();
      }}
      className="space-y-3"
    >
      {confirm && unsynced ? (
        <Notice tone="warning">
          {active ? "Es läuft noch ein Training." : "Ein Training wurde noch nicht übertragen."} Beim Abmelden werden lokale Trainingsdaten von diesem Gerät gelöscht.
        </Notice>
      ) : null}
      <Button variant={confirm && unsynced ? "danger" : "secondary"} size="lg" type="submit">
        <LogOut className="h-4 w-4" /> {confirm && unsynced ? "Trotzdem abmelden" : "Abmelden"}
      </Button>
    </form>
  );
}
