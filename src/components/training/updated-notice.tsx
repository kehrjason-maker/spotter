"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Notice } from "@/components/ui/notice";

const TEXTS: Record<string, string> = {
  "1": "Dein Plan wurde mit den neuen Angaben erstellt. Frühere Pläne bleiben in der Historie erhalten.",
  generated: "Dein neuer Plan ist aktiv. Frühere Pläne bleiben unter „Meine Pläne“ erhalten, abgeschlossene Trainings bleiben unverändert.",
  manual: "Dein eigener Plan ist jetzt aktiv. Frühere Pläne bleiben in der Historie erhalten.",
  version: "Änderungen gespeichert. Sie gelten ab deinem nächsten Training, abgeschlossene Trainings bleiben unverändert.",
  activated: "Plan aktiviert. Abgeschlossene Trainings bleiben unverändert in deinem Verlauf.",
  imported: "Plan importiert und aktiviert. Er gilt ab sofort auch auf „Heute“. Wähle unten eine Einheit und starte. Dein bisheriger Plan bleibt unter „Meine Pläne“ erhalten.",
};

function Inner() {
  const text = TEXTS[useSearchParams().get("updated") ?? ""];
  return text ? <Notice tone="success" className="mb-4">{text}</Notice> : null;
}

/** Bestätigung nach Planänderungen (?updated=…). Liest die URL im Browser, damit der Seiteninhalt ohne URL-Daten zwischengespeichert werden kann. */
export function UpdatedNotice() {
  return (
    <Suspense fallback={null}>
      <Inner />
    </Suspense>
  );
}
