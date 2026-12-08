import { ChevronRight, Download } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader, PageSkeleton } from "@/components/layout/page";
import { DeleteAccountForm, PromoForm } from "@/components/profile/forms";
import { ThemeSwitch } from "@/components/profile/theme-switch";
import { Card, SectionTitle } from "@/components/ui/card";
import { BRAND } from "@/config/brand";
import { requireUser } from "@/server/auth";
import { LogoutButton } from "@/components/profile/logout-button";
import { FeedbackForm } from "@/components/profile/feedback-form";
import { isEnabled } from "@/config/features";
import { MealScanSettings } from "@/components/profile/meal-scan-settings";
import { getEntitlement } from "@/server/entitlements";
import { hasConsent, mealScanAvailability } from "@/server/meal-scan/service";
import { getProfile } from "@/server/queries";
import { NewsletterSetting } from "@/components/profile/newsletter-setting";
import { newsletterState } from "@/lib/domain/consent/newsletter";
import { getNewsletterConsent } from "@/server/newsletter";

export const metadata = { title: "Profil" };

async function ProfileContent() {
  const { supabase, userId, email } = await requireUser();
  const [profile, ent, scan, scanConsent, newsletterRow] = await Promise.all([
    getProfile(supabase, userId),
    getEntitlement(supabase, userId),
    mealScanAvailability(supabase, userId),
    hasConsent(supabase, userId, "ai_meal_scan"),
    getNewsletterConsent(supabase, userId),
  ]);
  const newsletter = newsletterState(newsletterRow);
  // Foto-Erfassung nur zeigen, wenn sie eingerichtet ist – oder wenn eine Einwilligung besteht, die man widerrufen können muss.
  const showMealScan = scan.available || scanConsent;
  return (
    <>
      <PageHeader title="Profil" subtitle={email ?? undefined} />
      <div className="space-y-4">
        <Card className="p-0">
          <Link href="/onboarding?edit=1" className="flex items-center justify-between px-4 py-4 hover:bg-surface-2">
            <div>
              <p className="font-medium">Ziele, Körperdaten & Training</p>
              <p className="text-sm text-muted">Angaben ändern und Plan neu erstellen</p>
            </div>
            <ChevronRight className="h-5 w-5 text-muted" />
          </Link>
          {isEnabled("aiCoach") ? (
            <Link href="/coach" className="flex items-center justify-between border-t border-border px-4 py-4 hover:bg-surface-2">
              <div>
                <p className="font-medium">KI-Coach</p>
                <p className="text-sm text-muted">In Vorbereitung – was er können wird</p>
              </div>
              <ChevronRight className="h-5 w-5 text-muted" />
            </Link>
          ) : null}
        </Card>

        <Card>
          <SectionTitle>Mitgliedschaft</SectionTitle>
          <p className="text-[15px] font-medium">
            {ent.plan === "pro" ? `${BRAND.name} Pro` : `${BRAND.name} Free`}
            {ent.source === "beta" ? <span className="ml-2 text-sm font-normal text-muted">Beta: Pro-Funktionen inklusive</span> : null}
            {ent.endsAt ? <span className="ml-2 text-sm font-normal text-muted">bis {new Date(ent.endsAt).toLocaleDateString("de-DE")}</span> : null}
          </p>
          <div className="mt-3">
            <PromoForm />
          </div>
        </Card>

        <Card id="feedback">
          <SectionTitle>Beta-Feedback</SectionTitle>
          <p className="mb-3 text-sm text-muted">Fehler, nervige Abläufe, fehlende Übungen: kurz notieren, es landet direkt in der Auswertung für die nächste Version.</p>
          <FeedbackForm />
        </Card>

        <Card>
          <SectionTitle>Darstellung</SectionTitle>
          <ThemeSwitch />
        </Card>

        {showMealScan ? (
          <Card id="foto-erfassung">
            <SectionTitle>Essen fotografieren oder einsprechen (KI)</SectionTitle>
            <MealScanSettings />
          </Card>
        ) : null}

        <Card id="newsletter">
          <SectionTitle>Newsletter</SectionTitle>
          <NewsletterSetting subscribed={newsletter.subscribed} since={newsletter.since} />
        </Card>

        <Card>
          <SectionTitle>Deine Daten</SectionTitle>
          <a href="/api/export" className="flex items-center gap-2 text-[15px] font-medium hover:text-primary">
            <Download className="h-4 w-4" /> Alle Daten exportieren (JSON)
          </a>
          <p className="mt-2 text-sm text-muted">Zeitzone: {profile?.timezone}</p>
          <div className="mt-2 flex gap-4 text-sm text-muted">
            <Link href="/legal/privacy" className="underline-offset-4 hover:underline">Datenschutz</Link>
            <Link href="/legal/terms" className="underline-offset-4 hover:underline">Nutzungsbedingungen</Link>
          </div>
        </Card>

        <LogoutButton />

        <details className="rounded-card bg-surface p-4">
          <summary className="cursor-pointer text-sm text-muted">Konto löschen</summary>
          <div className="mt-4">
            <DeleteAccountForm />
          </div>
        </details>
      </div>
    </>
  );
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ProfileContent />
    </Suspense>
  );
}
