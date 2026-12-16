import { ArrowLeft, ChevronRight, Import, PencilRuler, Sparkles } from "lucide-react";
import Link from "next/link";

export const metadata = { title: "Neuer Plan" };

const OPTIONS = [
  {
    href: "/training/generate",
    icon: Sparkles,
    title: "Plan aus deinen Angaben generieren",
    text: "Ziel, Erfahrung, Trainingstage, Dauer, Geräte und Schwerpunkte beantworten. Du siehst den Plan vor dem Speichern und kannst alles ändern.",
  },
  {
    href: "/training/builder",
    icon: PencilRuler,
    title: "Leeren Plan selbst erstellen",
    text: "Trainingstage und Übungen selbst festlegen, Sätze und Wiederholungen direkt antippen und ändern.",
  },
  {
    href: "/training/import",
    icon: Import,
    title: "Plan importieren",
    text: "Aus einem Freigabelink, einer Datei, Text oder einer anderen App übernehmen.",
  },
] as const;

/** Einstieg für neue Pläne: generieren, selbst erstellen oder importieren. */
export default function NewPlanPage() {
  return (
    <div className="space-y-4 pt-4">
      <Link href="/training" className="inline-flex h-10 items-center gap-1 text-sm text-muted hover:text-text">
        <ArrowLeft className="h-4 w-4" /> Training
      </Link>
      <h1 className="text-[26px] font-semibold tracking-tight">Neuer Plan</h1>
      <ul className="space-y-2">
        {OPTIONS.map(({ href, icon: Icon, title, text }) => (
          <li key={href}>
            <Link href={href} className="flex items-center gap-4 rounded-card bg-surface p-4 hover:bg-surface-2 active:bg-surface-2">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary">
                <Icon className="h-6 w-6" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] font-semibold">{title}</span>
                <span className="mt-0.5 block text-[13px] text-muted">{text}</span>
              </span>
              <ChevronRight className="h-5 w-5 shrink-0 text-muted" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      <p className="text-[13px] text-muted">Du siehst jeden neuen Plan, bevor er gespeichert wird. Abgeschlossene Trainings bleiben in jedem Fall unverändert.</p>
    </div>
  );
}
