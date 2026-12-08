import { Activity, Dumbbell, LineChart, Salad } from "lucide-react";
import { LogoMark } from "@/components/brand/logo";
import { ButtonLink } from "@/components/ui/button";
import { BRAND } from "@/config/brand";

export const metadata = { title: "Willkommen" };

const POINTS = [
  { icon: Dumbbell, title: "Training schnell erfassen", text: "Sätze mit einem Tipp abhaken, die letzte Leistung immer im Blick. Funktioniert auch im Funkloch." },
  { icon: Activity, title: "Progression mit Begründung", text: "Gewicht und Wiederholungen fürs nächste Mal aus deinen echten Trainings, nachvollziehbar erklärt." },
  { icon: LineChart, title: "Plan nach deinen Zielen", text: "Erstellen lassen, selbst bauen oder aus Hevy bzw. Alpha Progression übernehmen." },
  { icon: Salad, title: "Ernährung einfach mittracken", text: "Lebensmittelsuche, Barcode und eigene Rezepte. Ein Kalorienziel ist optional." },
];

export default function WelcomePage() {
  return (
    <main className="pt-safe pb-safe mx-auto flex min-h-dvh max-w-md flex-col px-5">
      <div className="flex flex-1 flex-col justify-center py-10">
        <LogoMark className="h-14 w-14" title={BRAND.name} />
        <h1 className="mt-6 text-4xl font-semibold tracking-tight">{BRAND.name}</h1>
        <p className="mt-2 text-lg text-muted">{BRAND.tagline}</p>
        <p className="mt-3 w-fit rounded-full bg-surface-2 px-3 py-1 text-xs font-medium text-muted">Geschlossene Beta</p>
        <ul className="mt-10 space-y-5">
          {POINTS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex gap-4">
              <Icon className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
              <div>
                <p className="font-medium">{title}</p>
                <p className="mt-0.5 text-sm text-muted">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <div className="space-y-3 pb-6">
        <ButtonLink href="/signup" size="lg">
          Konto erstellen
        </ButtonLink>
        <ButtonLink href="/login" size="lg" variant="ghost">
          Ich habe bereits ein Konto
        </ButtonLink>
      </div>
    </main>
  );
}
