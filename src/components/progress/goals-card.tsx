"use client";

import { Check, Plus, Target, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, IconTile, SectionTitle } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress";
import { Sheet } from "@/components/ui/sheet";
import { MUSCLE_LABELS_DE, MUSCLES } from "@/lib/domain/muscles";
import { GOAL_KIND_LABELS_DE, GOAL_KINDS, type GoalKind, type GoalProgress, type TrainingGoal } from "@/lib/domain/progress/goals";
import { archiveTrainingGoal, createTrainingGoal } from "@/server/goal-actions";

interface Props {
  goals: { goal: TrainingGoal; progress: GoalProgress }[];
  available: boolean;
  exercises: { id: string; name: string }[];
}

function title(g: TrainingGoal, exName: (id: string) => string): string {
  const ex = g.exerciseId ? exName(g.exerciseId) : "";
  switch (g.kind) {
    case "exercise_weight":
      return `${String(g.targetValue).replace(".", ",")} kg ${ex}`;
    case "exercise_reps":
      return `${g.targetValue} Wiederholungen ${ex}`;
    case "weekly_sessions":
      return `${g.targetValue} Trainings pro Woche`;
    case "muscle_frequency":
      return `${MUSCLE_LABELS_DE[g.muscleId as keyof typeof MUSCLE_LABELS_DE] ?? g.muscleId} ${g.targetValue}× pro Woche`;
    case "maintain_strength":
      return `Kraft halten: ${ex}`;
  }
}

/** Langfristige Ziele mit Fortschritt und Zwischenziel; Anlegen über ein kurzes Formular. */
export function GoalsCard({ goals, available, exercises }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const names = new Map(exercises.map((e) => [e.id, e.name]));
  const exName = (id: string) => names.get(id) ?? id;
  return (
    <Card aria-labelledby="goals-title">
      <SectionTitle
        action={
          available ? (
            <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" /> Ziel hinzufügen
            </Button>
          ) : null
        }
      >
        <span id="goals-title">Ziele</span>
      </SectionTitle>
      {!available ? (
        <p className="text-sm text-muted">Ziele sind nach dem nächsten Datenbank-Update verfügbar.</p>
      ) : goals.length === 0 ? (
        <p className="text-sm text-muted">Lege ein Ziel fest, z. B. 120 kg Bankdrücken, zehn Klimmzüge oder vier Trainings pro Woche. Der Fortschritt kommt aus deinen erfassten Trainings.</p>
      ) : (
        <ul className="space-y-3">
          {goals.map(({ goal, progress }) => (
            <li key={goal.id}>
              <div className="flex items-start gap-3">
                <IconTile>{progress.achieved ? <Check size={17} /> : <Target size={17} />}</IconTile>
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-medium">
                    {title(goal, exName)}
                    {progress.achieved ? <span className="ml-2 rounded bg-primary-soft px-1.5 py-0.5 text-[12px] font-semibold text-primary">erreicht</span> : null}
                  </p>
                  <p className="text-[13px] text-muted tabular">{progress.status}</p>
                  {progress.milestone ? <p className="text-[13px] text-text">{progress.milestone}</p> : null}
                </div>
                <button
                  type="button"
                  aria-label={`Ziel „${title(goal, exName)}“ entfernen`}
                  className="grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-surface-2"
                  onClick={async () => {
                    if ((await archiveTrainingGoal(goal.id)).ok) router.refresh();
                  }}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {progress.share !== null ? <ProgressBar value={progress.share * 100} max={100} label={`Fortschritt ${title(goal, exName)}`} className="mt-1.5 ml-[3.25rem]" /> : null}
            </li>
          ))}
        </ul>
      )}
      <Sheet open={open} onClose={() => setOpen(false)} title="Neues Ziel">
        {open ? <GoalForm exercises={exercises} onDone={() => { setOpen(false); router.refresh(); }} /> : null}
      </Sheet>
    </Card>
  );
}

const inputCls = "h-11 w-full rounded-xl border border-border bg-surface-2 px-3 text-[16px] focus:border-primary focus:outline-none";

function GoalForm({ exercises, onDone }: { exercises: { id: string; name: string }[]; onDone: () => void }) {
  const [kind, setKind] = useState<GoalKind>("exercise_weight");
  const [exerciseId, setExerciseId] = useState(exercises[0]?.id ?? "");
  const [muscleId, setMuscleId] = useState<string>("chest");
  const [target, setTarget] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const needsExercise = kind === "exercise_weight" || kind === "exercise_reps" || kind === "maintain_strength";
  const unit = kind === "exercise_weight" ? "kg" : kind === "exercise_reps" ? "Wiederholungen" : kind === "maintain_strength" ? null : "pro Woche";
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const t = target.trim() === "" ? null : Number(target.replace(",", "."));
        try {
          const res = await createTrainingGoal({ kind, exerciseId: needsExercise ? exerciseId : null, muscleId: kind === "muscle_frequency" ? muscleId : null, targetValue: unit ? t : null });
          if (!res.ok) setError(res.message ?? "Speichern fehlgeschlagen.");
          else onDone();
        } catch {
          setError("Keine Verbindung. Ziele lassen sich nur online speichern.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="block">
        <span className="mb-1 block text-[13px] text-muted">Art</span>
        <select value={kind} onChange={(e) => setKind(e.target.value as GoalKind)} className={inputCls} aria-label="Art des Ziels">
          {GOAL_KINDS.map((k) => (
            <option key={k} value={k}>
              {GOAL_KIND_LABELS_DE[k]}
            </option>
          ))}
        </select>
      </label>
      {needsExercise ? (
        exercises.length ? (
          <label className="block">
            <span className="mb-1 block text-[13px] text-muted">Übung (aus deinen Trainings)</span>
            <select value={exerciseId} onChange={(e) => setExerciseId(e.target.value)} className={inputCls} aria-label="Übung">
              {exercises.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="text-sm text-muted">Trainiere die Übung zuerst einmal, dann kannst du ein Ziel dafür festlegen.</p>
        )
      ) : null}
      {kind === "muscle_frequency" ? (
        <label className="block">
          <span className="mb-1 block text-[13px] text-muted">Muskelgruppe</span>
          <select value={muscleId} onChange={(e) => setMuscleId(e.target.value)} className={inputCls} aria-label="Muskelgruppe">
            {MUSCLES.map((m) => (
              <option key={m} value={m}>
                {MUSCLE_LABELS_DE[m]}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {unit ? (
        <label className="block">
          <span className="mb-1 block text-[13px] text-muted">Zielwert ({unit})</span>
          <input value={target} onChange={(e) => setTarget(e.target.value)} inputMode="decimal" className={inputCls} aria-label={`Zielwert in ${unit}`} required />
        </label>
      ) : (
        <p className="text-[13px] text-muted">Ausgangswert ist dein aktuelles geschätztes 1RM. Als gehalten gilt alles ab 95 % davon.</p>
      )}
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <Button type="submit" size="lg" disabled={busy || (needsExercise && !exercises.length)}>
        {busy ? "Wird gespeichert …" : "Ziel speichern"}
      </Button>
    </form>
  );
}
