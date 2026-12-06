import { Download } from "lucide-react";
import Link from "next/link";
import { Card, SectionTitle } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { buttonClass } from "@/components/ui/button";
import type { createClient } from "@/lib/supabase/server";
import { getPendingShare } from "@/server/pending-share";
import { ActivatePlanButton, DismissPendingShare } from "./plan-library-actions";

type Db = Awaited<ReturnType<typeof createClient>>;

const SOURCE_LABELS: Record<string, string> = { generated: "Erstellt von Spotter", manual: "Eigener Plan", imported: "Importiert", shared: "Geteilt erhalten", coach: "Coach" };

/** Hinweis auf einen geteilten Plan, der nach Registrierung/Anmeldung auf den Import wartet. */
export async function PendingShareBanner() {
  const token = await getPendingShare();
  if (!token) return null;
  return (
    <Notice tone="success" className="mb-4 flex flex-wrap items-center gap-2">
      <span className="flex-1">Ein geteilter Trainingsplan wartet auf dich.</span>
      <Link href="/training/import?pending=1" className={buttonClass("primary", "sm")}>
        Ansehen & importieren
      </Link>
      <DismissPendingShare />
    </Notice>
  );
}

/** Gespeicherte, nicht aktive Pläne (z. B. Importe ohne Aktivierung). */
export async function SavedPlans({ supabase, userId }: { supabase: Db; userId: string }) {
  const { data } = await supabase
    .from("training_plans")
    .select("id, name, source, created_at")
    .eq("user_id", userId)
    .eq("is_active", false)
    .is("archived_at", null)
    .order("created_at", { ascending: false })
    .limit(8);
  if (!data?.length) return null;
  return (
    <Card>
      <SectionTitle>Gespeicherte Pläne</SectionTitle>
      <ul className="divide-y divide-border">
        {data.map((p) => (
          <li key={p.id} className="flex items-center gap-2 py-2.5">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-medium">{p.name}</span>
              <span className="block text-[12px] text-muted">
                {SOURCE_LABELS[p.source] ?? p.source} · {new Date(p.created_at).toLocaleDateString("de-DE")}
              </span>
            </span>
            <a href={`/api/plan-export?plan=${p.id}`} download aria-label={`${p.name} als Datei exportieren`} className="grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-surface-2">
              <Download className="h-4 w-4" />
            </a>
            <ActivatePlanButton planId={p.id} planName={p.name} />
          </li>
        ))}
      </ul>
    </Card>
  );
}
