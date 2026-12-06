"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { dismissPendingShare } from "@/server/import-actions";
import { activatePlan } from "@/server/share-actions";

export function ActivatePlanButton({ planId, planName }: { planId: string; planName: string }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!confirm)
    return (
      <Button size="sm" variant="secondary" onClick={() => setConfirm(true)}>
        Aktivieren
      </Button>
    );
  return (
    <span className="flex items-center gap-1">
      <Button size="sm" variant="ghost" onClick={() => setConfirm(false)} aria-label="Abbrechen">
        <X className="h-4 w-4" />
      </Button>
      <Button
        size="sm"
        disabled={busy}
        aria-label={`${planName} als aktiven Plan verwenden`}
        onClick={async () => {
          setBusy(true);
          const res = await activatePlan(planId);
          setBusy(false);
          if (res.ok) router.refresh();
        }}
      >
        Aktiven Plan ersetzen
      </Button>
    </span>
  );
}

export function DismissPendingShare() {
  return (
    <Button size="sm" variant="ghost" onClick={() => void dismissPendingShare()}>
      Verwerfen
    </Button>
  );
}
