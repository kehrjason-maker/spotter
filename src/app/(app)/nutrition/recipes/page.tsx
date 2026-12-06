import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page";
import { CollectionsManager } from "@/components/nutrition/collections-manager";

export const metadata = { title: "Rezepte und Mahlzeiten" };

export default function RecipesPage() {
  return (
    <>
      <Link href="/nutrition" className="-mb-2 mt-3 inline-flex items-center gap-1 text-sm text-muted hover:text-text">
        <ChevronLeft className="h-4 w-4" /> Ernährung
      </Link>
      <PageHeader title="Rezepte und Mahlzeiten" />
      <CollectionsManager />
    </>
  );
}
