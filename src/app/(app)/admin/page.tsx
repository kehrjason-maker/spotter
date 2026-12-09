import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader, PageSkeleton } from "@/components/layout/page";
import { BetaSettingsForm, CreateInvitesForm, FeedbackStatusSelect, InviteToggle } from "@/components/admin/admin-controls";
import { Card, SectionTitle } from "@/components/ui/card";
import { FEEDBACK_ANY_LABELS } from "@/lib/domain/feedback/feedback";
import type { FeedbackRow } from "@/lib/domain/feedback/csv";
import { requireUser } from "@/server/auth";

export const metadata = { title: "Beta-Verwaltung" };

interface AccessData {
  settings: { invite_required: boolean; max_members: number | null };
  members: { active: number; by_source: Record<string, number> };
  invites: { code: string; max_uses: number; used_count: number; valid_until: string | null; active: boolean; note: string | null; created_at: string }[];
}
interface Metrics {
  funnel: Record<string, number>;
  workouts: Record<string, number>;
  retention: Record<string, { eligible: number; retained: number }>;
  active_last_7_days: number;
  returning_users: number;
  feedback_by_category: Record<string, number>;
  errors_7_days: number;
}
interface Errors {
  by_kind: { source: string; kind: string; count: number; devices: number; last_seen: string }[];
  latest: { id: number; source: string; kind: string; area: string | null; message: string | null; app_version: string | null; agent: string | null; created_at: string }[];
}

const FUNNEL_LABELS: Record<string, string> = {
  registered: "Registriert",
  email_confirmed: "E-Mail bestätigt",
  onboarding_completed: "Onboarding abgeschlossen",
  has_plan: "Trainingsplan vorhanden",
  started_workout: "Erstes Training gestartet",
  saved_workout: "Erstes Training gespeichert",
  logged_food: "Ernährung erfasst",
  sent_feedback: "Feedback gesendet",
};
const SOURCE_LABELS: Record<string, string> = { invite: "per Einladung", open: "offen registriert", existing: "vor der Beta", admin: "Test/Support" };
const dt = (iso: string) => new Date(iso).toLocaleString("de-DE", { timeZone: "Europe/Berlin", dateStyle: "short", timeStyle: "short" });
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "–");

async function AdminContent() {
  const { supabase } = await requireUser();
  const { data: isAdmin } = await supabase.rpc("is_app_admin");
  if (isAdmin !== true) notFound();
  const h = await headers();
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const [access, metrics, feedback, errors] = await Promise.all([
    supabase.rpc("admin_beta_access").then((r) => r.data as AccessData),
    supabase.rpc("admin_beta_metrics").then((r) => r.data as Metrics),
    supabase.rpc("admin_feedback", { p_limit: 100 }).then((r) => (r.data as FeedbackRow[]) ?? []),
    supabase.rpc("admin_app_errors", { p_days: 7 }).then((r) => r.data as Errors),
  ]);
  const shots = feedback.filter((f) => f.screenshot_path).map((f) => f.screenshot_path!);
  const signed = shots.length ? (await supabase.storage.from("feedback").createSignedUrls(shots, 3600)).data ?? [] : [];
  const shotUrl = new Map(signed.map((s) => [s.path ?? "", s.signedUrl] as const));
  const registered = metrics.funnel.registered ?? 0;

  return (
    <>
      <PageHeader title="Beta-Verwaltung" subtitle="Nur für Admins sichtbar" />
      <div className="space-y-4">
        <Card>
          <SectionTitle>Zugang</SectionTitle>
          <p className="mb-3 text-sm text-muted">
            {access.members.active} aktive Beta-Konten{access.settings.max_members ? ` von höchstens ${access.settings.max_members}` : ""} ·{" "}
            {Object.entries(access.members.by_source)
              .map(([k, v]) => `${v} ${SOURCE_LABELS[k] ?? k}`)
              .join(", ")}
          </p>
          <BetaSettingsForm inviteRequired={access.settings.invite_required} maxMembers={access.settings.max_members} />
        </Card>

        <Card>
          <SectionTitle>Einladungscodes</SectionTitle>
          <CreateInvitesForm siteUrl={siteUrl} />
          {access.invites.length ? (
            <ul className="mt-4 divide-y divide-border text-sm">
              {access.invites.map((i) => (
                <li key={i.code} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <p className={i.active ? "font-mono" : "font-mono text-muted line-through"}>{i.code}</p>
                    <p className="text-xs text-muted">
                      {i.used_count}/{i.max_uses} genutzt{i.valid_until ? ` · bis ${dt(i.valid_until)}` : ""}
                      {i.note ? ` · ${i.note}` : ""}
                    </p>
                  </div>
                  <InviteToggle code={i.code} active={i.active} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-muted">Noch keine Codes.</p>
          )}
        </Card>

        <Card>
          <SectionTitle>Kennzahlen (ohne Test-/Supportkonten)</SectionTitle>
          <dl className="divide-y divide-border text-sm">
            {Object.entries(FUNNEL_LABELS).map(([k, label]) => (
              <div key={k} className="flex justify-between py-1.5">
                <dt className="text-muted">{label}</dt>
                <dd className="tabular">
                  {metrics.funnel[k] ?? 0} <span className="text-muted">({pct(metrics.funnel[k] ?? 0, registered)})</span>
                </dd>
              </div>
            ))}
            <div className="flex justify-between py-1.5">
              <dt className="text-muted">Aktiv in den letzten 7 Tagen</dt>
              <dd className="tabular">{metrics.active_last_7_days}</dd>
            </div>
            <div className="flex justify-between py-1.5">
              <dt className="text-muted">Wiederkehrend (≥ 2 aktive Tage)</dt>
              <dd className="tabular">{metrics.returning_users}</dd>
            </div>
            {(["d1", "d7", "d14"] as const).map((d) => (
              <div key={d} className="flex justify-between py-1.5">
                <dt className="text-muted">{d.toUpperCase()}-Retention</dt>
                <dd className="tabular">
                  {metrics.retention[d] ? `${metrics.retention[d].retained}/${metrics.retention[d].eligible} (${pct(metrics.retention[d].retained, metrics.retention[d].eligible)})` : "–"}
                </dd>
              </div>
            ))}
            <div className="flex justify-between py-1.5">
              <dt className="text-muted">Workouts vollständig / teilweise / abgebrochen</dt>
              <dd className="tabular">
                {metrics.workouts.completed ?? 0} / {metrics.workouts.partial ?? 0} / {metrics.workouts.aborted ?? 0}
              </dd>
            </div>
          </dl>
          <p className="mt-2 text-xs text-muted">Aktiver Tag = App geöffnet, Training gestartet oder Essen erfasst. Retention zählt Aktivität genau am Tag 1, 7 bzw. 14 nach der Registrierung.</p>
        </Card>

        <Card>
          <SectionTitle action={<a href="/api/admin/feedback" className="text-sm font-medium text-primary">CSV exportieren</a>}>Feedback</SectionTitle>
          {feedback.length ? (
            <ul className="divide-y divide-border">
              {feedback.map((f) => (
                <li key={f.id} className="space-y-1 py-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-muted">
                      {dt(f.created_at)} · {FEEDBACK_ANY_LABELS[f.category] ?? f.category}
                      {f.area ? ` · ${f.area}` : ""} · #{f.reporter}
                    </p>
                    <FeedbackStatusSelect id={f.id} status={f.status as "new"} />
                  </div>
                  <p className="font-medium">{f.message}</p>
                  {f.details ? <p className="whitespace-pre-wrap text-muted">{f.details}</p> : null}
                  <p className="text-xs text-muted">
                    {f.page ?? "–"} · Version {f.app_version ?? "?"}
                    {f.tech_info ? ` · ${String(f.tech_info.agent ?? "")} ${String(f.tech_info.viewport ?? "")}${f.tech_info.standalone ? " · installiert" : ""}` : ""}
                  </p>
                  {f.screenshot_path && shotUrl.get(f.screenshot_path) ? (
                    <a href={shotUrl.get(f.screenshot_path) ?? undefined} target="_blank" rel="noreferrer" className="text-xs font-medium text-primary">
                      Screenshot öffnen
                    </a>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">Noch kein Feedback.</p>
          )}
        </Card>

        <Card>
          <SectionTitle>Technische Fehler (7 Tage)</SectionTitle>
          {errors.by_kind.length ? (
            <>
              <ul className="divide-y divide-border text-sm">
                {errors.by_kind.map((e) => (
                  <li key={`${e.source}-${e.kind}`} className="flex justify-between py-1.5">
                    <span>
                      {e.kind} <span className="text-muted">({e.source})</span>
                    </span>
                    <span className="tabular text-muted">
                      {e.count}× · {e.devices} Geräte · zuletzt {dt(e.last_seen)}
                    </span>
                  </li>
                ))}
              </ul>
              <details className="mt-3">
                <summary className="cursor-pointer text-sm text-muted">Letzte 50 Einträge</summary>
                <ul className="mt-2 space-y-2 text-xs">
                  {errors.latest.map((e) => (
                    <li key={e.id} className="rounded-lg bg-surface-2 p-2">
                      <p className="text-muted">
                        {dt(e.created_at)} · {e.kind} · {e.area ?? "–"} · {e.agent ?? "–"} · {e.app_version ?? "?"}
                      </p>
                      <p className="break-words font-mono">{e.message}</p>
                    </li>
                  ))}
                </ul>
              </details>
            </>
          ) : (
            <p className="text-sm text-muted">Keine Fehler gemeldet.</p>
          )}
        </Card>
      </div>
    </>
  );
}

export default function AdminPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AdminContent />
    </Suspense>
  );
}
