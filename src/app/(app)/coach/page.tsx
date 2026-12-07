import { notFound } from "next/navigation";
import { PageHeader } from "@/components/layout/page";
import { isEnabled } from "@/config/features";
import { Card } from "@/components/ui/card";

export const metadata = { title: "Coach" };

const PLANNED = [
  "Fragen zu deinen echten Trainings- und Ernährungsdaten beantworten",
  "Planänderungen vorschlagen – erst nach deiner Bestätigung angewendet und jederzeit rückgängig zu machen",
  "Wöchentlicher Report mit konkreten, messbaren Empfehlungen",
];

export default function CoachPage() {
  // Nebenfunktion ausgeblendet (src/config/features.ts); Seite bleibt im Code für später.
  if (!isEnabled("aiCoach")) notFound();
  return (
    <>
      <PageHeader title="Coach" />
      <Card>
        <p className="text-[15px] font-medium">Noch nicht verfügbar</p>
        <p className="mt-1 text-sm text-muted">
          Der Coach wird freigeschaltet, sobald Workout- und Ernährungstracking genug Daten liefern, auf die er sich stützen kann. Er wird dann:
        </p>
        <ul className="mt-3 space-y-2 text-sm">
          {PLANNED.map((p) => (
            <li key={p} className="flex gap-2">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
              {p}
            </li>
          ))}
        </ul>
        <p className="mt-4 text-[13px] text-muted">
          Vor der ersten Nutzung fragt Spotter dich ausdrücklich, ob deine Daten an einen KI-Anbieter übermittelt werden dürfen.
        </p>
      </Card>
    </>
  );
}
