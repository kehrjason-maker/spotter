import { Activity, Dumbbell, LineChart, Salad } from "lucide-react";
import { LogoMark } from "@/components/brand/logo";
import { ButtonLink } from "@/components/ui/button";
import { BRAND } from "@/config/brand";

export const metadata = { title: "Willkommen" };

const POINTS = [
  { icon: Dumbbell, title: "Trainingsplan nach deinen Prioritäten", text: "Volumen, Frequenz und Übungsauswahl richten sich nach den Muskelgruppen, die dir wichtig sind." },
  { icon: Salad, title: "Kalorien- und Makroziele mit Begründung", text: "Transparent berechnet und später anhand deines echten Gewichtstrends angepasst." },
  { icon: LineChart, title: "Fortschritt, den du verstehst", text: "Geglätteter Gewichtstrend statt Tagesschwankungen." },
  { icon: Activity, title: "Ehrlich zu deinen Daten", text: "Keine erfundenen Werte. Fehlende Daten werden als fehlend angezeigt." },
];

export default function WelcomePage() {
  return (
    <main className="pt-safe pb-safe mx-auto flex min-h-dvh max-w-md flex-col px-5">
      <div className="flex flex-1 flex-col justify-center py-10">
        <LogoMark className="h-14 w-14" title={BRAND.name} />
        <h1 className="mt-6 text-4xl font-semibold tracking-tight">{BRAND.name}</h1>
        <p className="mt-2 text-lg text-muted">{BRAND.tagline}</p>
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
          Kostenlos starten
        </ButtonLink>
        <ButtonLink href="/login" size="lg" variant="ghost">
          Ich habe bereits ein Konto
        </ButtonLink>
      </div>
    </main>
  );
}
