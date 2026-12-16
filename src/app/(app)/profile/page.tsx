import { Download, FileText, Lock, MessageSquareText, Sheet, ShieldCheck, SlidersHorizontal, Sparkles } from "lucide-react";
import { Suspense } from "react";
import { PageSkeleton, TabHeader } from "@/components/layout/page";
import { DeleteAccountForm, PromoForm } from "@/components/profile/forms";
import { ThemeSwitch } from "@/components/profile/theme-switch";
import { Card, ListRowContent, ListRowLink, SectionTitle, listGroupClass, listRowClass } from "@/components/ui/card";
import { BRAND } from "@/config/brand";
import { requireUser } from "@/server/auth";
import { LogoutButton } from "@/components/profile/logout-button";
import { APP_VERSION_LABEL } from "@/lib/app-version";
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
  const [profile, ent, scan, scanConsent, newsletterRow, isAdmin] = await Promise.all([
    getProfile(supabase, userId),
    getEntitlement(supabase, userId),
    mealScanAvailability(supabase, userId),
    hasConsent(supabase, userId, "ai_meal_scan"),
    getNewsletterConsent(supabase, userId),
    supabase.rpc("is_app_admin").then((r) => r.data === true),
  ]);
  const newsletter = newsletterState(newsletterRow);
  // KI-Erfassung nur zeigen, wenn sie eingerichtet und für dieses Konto freigeschaltet ist (Closed Beta: gesperrte
  // Funktionen bleiben unsichtbar, siehe aiFoodLockedEntry) – oder wenn eine Einwilligung besteht, die man widerrufen können muss.
  const showMealScan = (scan.available && (!scan.locked || isEnabled("aiFoodLockedEntry"))) || scanConsent;
  return (
    <>
      <TabHeader eyebrow="Konto & Einstellungen" title="Profil" />
      <div className="space-y-4">
        <section aria-labelledby="settings-title" className="rounded-card bg-surface p-4">
          <h2 id="settings-title" className="text-xl font-bold tracking-tight">
            Dein Konto
          </h2>
          {email ? <p className="mb-3 truncate text-[13px] text-muted">{email}</p> : <div className="mb-3" />}
          <nav aria-label="Konto" className={listGroupClass}>
            <ListRowLink href="/onboarding?edit=1" icon={<SlidersHorizontal size={17} />} title="Ziele, Körperdaten & Training" meta="Angaben ändern und Plan neu erstellen" />
            <ListRowLink
              href="/profile/feedback"
              icon={<MessageSquareText size={17} />}
              title="Feedback geben"
              meta="Fehler melden, Verbesserung vorschlagen, Übung oder Lebensmittel fehlt"
            />
            {isAdmin ? (
              <ListRowLink href="/admin" icon={<ShieldCheck size={17} />} title="Beta-Verwaltung" meta="Einladungen, Feedback, Fehler und Kennzahlen" />
            ) : null}
            {isEnabled("aiCoach") ? <ListRowLink href="/coach" icon={<Sparkles size={17} />} title="KI-Coach" meta="In Vorbereitung – was er können wird" /> : null}
          </nav>
        </section>

        <Card>
          <SectionTitle>Beta-Zugang</SectionTitle>
          <p className="text-[15px]">
            {ent.source === "beta" ? "Du testest die geschlossene Beta. Alle verfügbaren Funktionen sind während der Beta kostenlos." : ent.plan === "pro" ? `${BRAND.name} Pro` : `${BRAND.name} Free`}
            {ent.endsAt ? <span className="ml-2 text-sm text-muted">bis {new Date(ent.endsAt).toLocaleDateString("de-DE")}</span> : null}
          </p>
          <details className="mt-3">
            <summary className="cursor-pointer text-sm text-muted">Freischaltcode einlösen</summary>
            <div className="mt-3">
              <PromoForm />
            </div>
          </details>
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
          <div className={listGroupClass}>
            <a href="/api/export" className={listRowClass}>
              <ListRowContent icon={<Download size={17} />} title="Alle Daten exportieren" meta="Als JSON-Datei" />
            </a>
            <a href="/api/export/workouts" className={listRowClass} download>
              <ListRowContent icon={<Sheet size={17} />} title="Trainings als Tabelle" meta="CSV für Excel oder Numbers" />
            </a>
            <ListRowLink href="/legal/privacy" icon={<Lock size={17} />} title="Datenschutz" />
            <ListRowLink href="/legal/terms" icon={<FileText size={17} />} title="Nutzungsbedingungen" />
          </div>
          <p className="mt-3 text-[13px] text-muted">Zeitzone: {profile?.timezone}</p>
        </Card>

        <LogoutButton />

        <details className="rounded-card bg-surface p-4">
          <summary className="cursor-pointer text-sm text-muted">Konto löschen</summary>
          <div className="mt-4">
            <DeleteAccountForm />
          </div>
        </details>
        <p className="pb-2 text-center text-xs text-muted">
          {BRAND.name} Beta · Version {APP_VERSION_LABEL}
        </p>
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
