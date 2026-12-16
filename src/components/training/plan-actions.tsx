"use client";

import { Archive, ArchiveRestore, BatteryCharging, CircleCheck, Copy, Download, FilePlus2, PencilLine, Pencil, Share2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Menu, MenuButton, MenuLink } from "@/components/ui/menu";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { SharePlanSheet } from "@/components/import/share-plan";
import { DeloadStartSheet } from "@/components/training/deload";
import { activatePlan } from "@/server/share-actions";
import { deletePlan, duplicatePlan, renamePlan, setPlanArchived } from "@/server/plan-actions";

export interface PlanRef {
  id: string;
  name: string;
  isActive: boolean;
  archived: boolean;
}

/**
 * Aktionen eines Plans gesammelt in einem Kontextmenü: Bearbeiten, Aktivieren, Umbenennen, Duplizieren,
 * Teilen, Exportieren, Archivieren, Löschen. Für den aktiven Plan zusätzlich „Neuen Plan erstellen“.
 * `activeName`: Name des aktiven Plans, damit „Aktivieren“ den Wechsel klar benennt.
 */
export function PlanMenu({
  plan,
  withCreate,
  activeName,
  canStartDeload,
}: {
  plan: PlanRef;
  withCreate?: boolean;
  activeName?: string | null;
  /** Aktiver Plan ohne laufende Entlastungswoche: „Entlastungswoche starten“ anbieten. */
  canStartDeload?: boolean;
}) {
  const router = useRouter();
  const [renameOpen, setRenameOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [activateOpen, setActivateOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deloadOpen, setDeloadOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const run = (fn: () => Promise<{ ok: boolean; message?: string; planId?: string }>, after?: (r: { planId?: string }) => void) =>
    start(async () => {
      setError(null);
      const res: { ok: boolean; message?: string; planId?: string } = await fn().catch(() => ({ ok: false, message: "Keine Verbindung. Bitte später erneut versuchen." }));
      if (!res.ok) return setError(res.message ?? "Das hat nicht geklappt.");
      if (after) after(res);
      else router.refresh();
    });

  return (
    <>
      <Menu label={`Weitere Aktionen für ${plan.name}`}>
        {(close) => (
          <>
            <MenuLink href={`/training/builder?plan=${plan.id}`} onSelect={close}>
              <PencilLine className="h-4 w-4 text-muted" /> Bearbeiten
            </MenuLink>
            {!plan.isActive && !plan.archived ? (
              <MenuButton
                onClick={() => {
                  close();
                  setActivateOpen(true);
                }}
              >
                <CircleCheck className="h-4 w-4 text-muted" /> Aktivieren
              </MenuButton>
            ) : null}
            <MenuButton
              onClick={() => {
                close();
                setRenameOpen(true);
              }}
            >
              <Pencil className="h-4 w-4 text-muted" /> Umbenennen
            </MenuButton>
            <MenuButton
              disabled={pending}
              onClick={() => {
                close();
                run(
                  () => duplicatePlan(plan.id),
                  (r) => r.planId && router.push(`/training/plans/${r.planId}?copied=1`),
                );
              }}
            >
              <Copy className="h-4 w-4 text-muted" /> Duplizieren
            </MenuButton>
            <MenuButton
              onClick={() => {
                close();
                setShareOpen(true);
              }}
            >
              <Share2 className="h-4 w-4 text-muted" /> Teilen
            </MenuButton>
            <MenuLink href={`/api/plan-export?plan=${plan.id}`} download onSelect={close}>
              <Download className="h-4 w-4 text-muted" /> Als Datei exportieren
            </MenuLink>
            {canStartDeload ? (
              <MenuButton
                onClick={() => {
                  close();
                  setDeloadOpen(true);
                }}
              >
                <BatteryCharging className="h-4 w-4 text-muted" /> Entlastungswoche starten
              </MenuButton>
            ) : null}
            {withCreate ? (
              <>
                <div className="my-1 border-t border-border" />
                <MenuLink href="/training/new" onSelect={close}>
                  <FilePlus2 className="h-4 w-4 text-muted" /> Neuen Plan erstellen
                </MenuLink>
              </>
            ) : null}
            {!plan.isActive ? (
              <>
                <div className="my-1 border-t border-border" />
                <MenuButton
                  disabled={pending}
                  onClick={() => {
                    close();
                    run(() => setPlanArchived(plan.id, !plan.archived));
                  }}
                >
                  {plan.archived ? <ArchiveRestore className="h-4 w-4 text-muted" /> : <Archive className="h-4 w-4 text-muted" />}
                  {plan.archived ? "Wiederherstellen" : "Archivieren"}
                </MenuButton>
                <MenuButton
                  danger
                  onClick={() => {
                    close();
                    setDeleteOpen(true);
                  }}
                >
                  <Trash2 className="h-4 w-4" /> Löschen
                </MenuButton>
              </>
            ) : null}
          </>
        )}
      </Menu>
      {error ? (
        <Notice tone="danger" className="mt-2">
          {error}
        </Notice>
      ) : null}
      {renameOpen ? <RenameSheet plan={plan} open onClose={() => setRenameOpen(false)} /> : null}
      {!plan.isActive ? (
        <ActivateSheet plan={plan} current={activeName ? { name: activeName } : null} open={activateOpen} onClose={() => setActivateOpen(false)} />
      ) : null}
      {!plan.isActive ? (
        <Sheet open={deleteOpen} onClose={() => !pending && setDeleteOpen(false)} title="Plan löschen?">
          <div className="space-y-4">
            <p className="text-[15px]">
              „{plan.name}“ wird mit allen Versionen endgültig gelöscht. Abgeschlossene Trainings, Rekorde und Verläufe bleiben erhalten.
            </p>
            {!plan.archived ? <p className="text-[14px] text-muted">Tipp: Archivieren blendet den Plan nur aus und lässt sich rückgängig machen.</p> : null}
            {error ? <Notice tone="danger">{error}</Notice> : null}
            <Button
              size="lg"
              variant="danger"
              className="w-full"
              disabled={pending}
              onClick={() =>
                run(
                  () => deletePlan(plan.id),
                  () => {
                    setDeleteOpen(false);
                    router.push("/training/plans");
                    router.refresh();
                  },
                )
              }
            >
              {pending ? "Wird gelöscht …" : "Endgültig löschen"}
            </Button>
            <Button size="lg" variant="ghost" className="w-full" disabled={pending} onClick={() => setDeleteOpen(false)}>
              Abbrechen
            </Button>
          </div>
        </Sheet>
      ) : null}
      <SharePlanSheet planId={plan.id} planName={plan.name} open={shareOpen} onClose={() => setShareOpen(false)} />
      {canStartDeload ? <DeloadStartSheet open={deloadOpen} onClose={() => setDeloadOpen(false)} /> : null}
    </>
  );
}

function RenameSheet({ plan, open, onClose }: { plan: PlanRef; open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [name, setName] = useState(plan.name);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Sheet open={open} onClose={() => !pending && onClose()} title="Plan umbenennen">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            setError(null);
            const res = await renamePlan(plan.id, name).catch(() => ({ ok: false, message: "Keine Verbindung." }));
            if (!res.ok) return setError(res.message ?? "Umbenennen fehlgeschlagen.");
            onClose();
            router.refresh();
          });
        }}
      >
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium">Name</span>
          <Input value={name} maxLength={80} autoFocus onChange={(e) => setName(e.target.value)} />
        </label>
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <Button type="submit" className="w-full" disabled={pending || !name.trim()}>
          {pending ? "Wird gespeichert …" : "Speichern"}
        </Button>
      </form>
    </Sheet>
  );
}

/**
 * Aktivieren mit Klarheit über den Wechsel: welcher Plan aktiv ist, welcher es wird und was sich ändert.
 * Abgeschlossene Trainings und ein laufendes Training bleiben unberührt.
 */
export function ActivatePlan({ plan, current }: { plan: PlanRef; current: { name: string } | null }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="lg" onClick={() => setOpen(true)}>
        Diesen Plan aktivieren
      </Button>
      <ActivateSheet plan={plan} current={current} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function ActivateSheet({ plan, current, open, onClose }: { plan: PlanRef; current: { name: string } | null; open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Sheet open={open} onClose={() => !pending && onClose()} title="Plan wechseln">
      <div className="space-y-4">
        <dl className="space-y-2 rounded-xl bg-surface-2 p-3 text-[15px]">
          <div className="flex gap-2">
            <dt className="w-24 shrink-0 text-muted">Aktuell</dt>
            <dd className="min-w-0 font-medium">{current ? current.name : "kein aktiver Plan"}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-24 shrink-0 text-muted">Neu aktiv</dt>
            <dd className="min-w-0 font-medium text-primary">{plan.name}</dd>
          </div>
        </dl>
        <ul className="space-y-1.5 text-[14px] text-muted">
          <li>• Ab sofort schlägt Spotter die Einheiten aus „{plan.name}“ vor, auch auf „Heute“.</li>
          <li>• Abgeschlossene Trainings, Rekorde und Verläufe bleiben unverändert.</li>
          <li>• Ein laufendes Training kannst du normal beenden; es bleibt dem bisherigen Plan zugeordnet.</li>
          {current ? <li>• „{current.name}“ bleibt gespeichert und lässt sich jederzeit wieder aktivieren.</li> : null}
        </ul>
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <Button
          size="lg"
          disabled={pending}
          onClick={() =>
            start(async () => {
              setError(null);
              const res = await activatePlan(plan.id).catch(() => ({ ok: false, message: "Keine Verbindung." }));
              if (!res.ok) return setError(res.message ?? "Plan konnte nicht aktiviert werden.");
              onClose();
              router.push("/training?updated=activated");
            })
          }
        >
          {pending ? "Wird aktiviert …" : "Plan aktivieren"}
        </Button>
        <Button size="lg" variant="ghost" disabled={pending} onClick={onClose}>
          Abbrechen
        </Button>
      </div>
    </Sheet>
  );
}
