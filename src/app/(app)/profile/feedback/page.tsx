import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page";
import { FeedbackForm } from "@/components/profile/feedback-form";

export const metadata = { title: "Feedback geben" };

export default function FeedbackPage() {
  return (
    <>
      <Link href="/profile" className="-ml-2 mt-4 inline-flex h-10 items-center gap-1 rounded-lg px-2 text-sm text-muted hover:bg-surface-2">
        <ArrowLeft className="h-4 w-4" aria-hidden /> Profil
      </Link>
      <PageHeader title="Feedback geben" subtitle="Fehler, Ideen, fehlende Übungen oder Lebensmittel: alles hilft, Spotter besser zu machen." />
      <FeedbackForm />
    </>
  );
}
