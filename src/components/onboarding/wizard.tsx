"use client";

import { ArrowLeft, PencilRuler, Search, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { Wordmark } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { ChipGroup, ChoiceList, Segmented, type ChoiceOption } from "@/components/ui/choice";
import { Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { getExercise } from "@/lib/domain/exercises/catalog";
import { searchExercises } from "@/lib/domain/exercises/search";
import { EQUIPMENT, EQUIPMENT_LABELS_DE, JOINT_LABELS_DE, type Equipment, type Joint } from "@/lib/domain/exercises/types";
import { PRIORITY_GROUP_LABELS_DE, PRIORITY_GROUPS, type PriorityGroup } from "@/lib/domain/muscles";
import { ACTIVITY_LABELS_DE, goalDirection, type ActivityLevel } from "@/lib/domain/nutrition/energy";
import { EXPERIENCE_LABELS_DE, GOAL_LABELS_DE, GOALS, type Experience, type Goal } from "@/lib/domain/training/types";
import { WEEKDAY_SHORT_DE } from "@/lib/dates";
import { MIN_AGE, onboardingSchema, planGeneratorSchema } from "@/lib/validation/onboarding";
import { computeSetup, generateTrainingPlan } from "@/lib/domain/onboarding/setup";
import { generatedToManualDays } from "@/lib/domain/training/plan-edit";
import { generatedPlanName } from "@/lib/domain/training/plan-info";
import { completeOnboarding } from "@/server/onboarding-actions";
import { createGeneratedPlan } from "@/server/plan-actions";
import { PlanPreview } from "./plan-preview";

export interface WizardState {
  displayName: string;
  primaryGoal: Goal | null;
  secondaryGoal: Goal | null;
  birthYear: string;
  sex: "male" | "female" | null;
  heightCm: string;
  weightKg: string;
  bodyFatPct: string;
  activityLevel: ActivityLevel | null;
  avgDailySteps: string;
  experience: Experience | null;
  daysPerWeek: number;
  sessionMinutes: number;
  preferredWeekdays: number[];
  location: "gym" | "home";
  equipment: Equipment[];
  priorities: PriorityGroup[];
  limitations: Joint[];
  excludedExerciseIds: string[];
  preferredExerciseIds: string[];
  ratePreference: "slow" | "moderate" | "fast";
  dietType: "omnivore" | "vegetarian" | "vegan" | "pescetarian";
  allergies: string[];
  intolerances: string[];
  mealsPerDay: number | null;
  acceptHealthProcessing: boolean;
}

export const EMPTY_WIZARD: WizardState = {
  displayName: "",
  primaryGoal: null,
  secondaryGoal: null,
  birthYear: "",
  sex: null,
  heightCm: "",
  weightKg: "",
  bodyFatPct: "",
  activityLevel: null,
  avgDailySteps: "",
  experience: null,
  daysPerWeek: 3,
  sessionMinutes: 60,
  preferredWeekdays: [],
  location: "gym",
  equipment: [],
  priorities: [],
  limitations: [],
  excludedExerciseIds: [],
  preferredExerciseIds: [],
  ratePreference: "moderate",
  dietType: "omnivore",
  allergies: [],
  intolerances: [],
  mealsPerDay: null,
  acceptHealthProcessing: false,
};

export const DRAFT_KEY = "spotter-onboarding-draft-v1";

const GOAL_DESCRIPTIONS: Record<Goal, string> = {
  muscle_gain: "Mehr Muskelmasse mit möglichst wenig Fettzunahme",
  fat_loss: "Körperfett reduzieren und Muskeln erhalten",
  strength: "Mehr Gewicht in den Grundübungen bewegen",
  recomposition: "Gleichzeitig Fett verlieren und Muskeln aufbauen",
  maintenance: "Gewicht halten und fit bleiben",
  general_fitness: "Gesünder, belastbarer und aktiver werden",
  performance: "Körperliche Leistungsfähigkeit steigern",
};

const ALLERGY_OPTIONS = ["Erdnüsse", "Schalenfrüchte", "Gluten", "Ei", "Milch", "Soja", "Fisch", "Krebstiere", "Sesam", "Sellerie", "Senf", "Lupinen", "Weichtiere", "Sulfite"];
const INTOLERANCE_OPTIONS = ["Laktose", "Fruktose", "Histamin", "Sorbit"];
const HOME_EQUIPMENT: Equipment[] = EQUIPMENT.filter((e) => e !== "bodyweight");

type StepId = "goal" | "body" | "everyday" | "training" | "focus" | "nutrition" | "finish";

function opt<T extends string | number>(value: T, label: string, description?: string): ChoiceOption<T> {
  return { value, label, description };
}

const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(",", ".")));

export function toPayload(s: WizardState) {
  return {
    ...s,
    birthYear: num(s.birthYear),
    heightCm: num(s.heightCm),
    weightKg: num(s.weightKg),
    bodyFatPct: num(s.bodyFatPct),
    avgDailySteps: num(s.avgDailySteps),
  };
}

/** Nur die Trainingsangaben aus dem Zustand (für „Plan generieren“). */
function planPayload(s: WizardState) {
  return {
    primaryGoal: s.primaryGoal,
    secondaryGoal: s.secondaryGoal,
    experience: s.experience,
    daysPerWeek: s.daysPerWeek,
    sessionMinutes: s.sessionMinutes,
    preferredWeekdays: s.preferredWeekdays,
    location: s.location,
    equipment: s.equipment,
    priorities: s.priorities,
    limitations: s.limitations,
    excludedExerciseIds: s.excludedExerciseIds,
    preferredExerciseIds: s.preferredExerciseIds,
  };
}

/** Entwurfsschlüssel des Planeditors (siehe plan-builder.tsx) für „Im Editor anpassen“. */
const PLAN_DRAFT_KEY = "spotter-plan-draft-v1";

export function OnboardingWizard({
  initial,
  isEdit,
  userId,
  keepPlanName = null,
  mode = "profile",
}: {
  initial?: WizardState;
  isEdit: boolean;
  userId: string;
  /** Bereits aktiver (z. B. importierter) Plan beim ersten Onboarding: bleibt aktiv, es wird kein Plan generiert. */
  keepPlanName?: string | null;
  /**
   * "profile": Onboarding bzw. „Angaben ändern“ (alle Schritte). "plan": nur ein neuer Trainingsplan
   * (Ziel, Training, Schwerpunkte, Vorschau); Körperdaten und Ernährung bleiben unberührt.
   */
  mode?: "profile" | "plan";
}) {
  const planMode = mode === "plan";
  const router = useRouter();
  // Entwürfe enthalten Gesundheitsdaten und gehören genau einem Konto (geteilte Geräte).
  const draftKey = `${DRAFT_KEY}:${userId}`;
  const [state, setState] = useState<WizardState>(initial ?? EMPTY_WIZARD);
  const [stepIndex, setStepIndex] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [restored, setRestored] = useState(false);
  // Bis zur Hydration sind Eingaben wirkungslos – Buttons erst danach aktiv (keine toten Buttons).
  const [ready, setReady] = useState(false);

  // Entwurf wiederherstellen (Schutz vor Datenverlust bei Reload)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Hydration-Signal
    setReady(true);
    if (isEdit) return;
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        const parsed = JSON.parse(raw) as { state: WizardState; step: number };
         
        setState({ ...EMPTY_WIZARD, ...parsed.state, acceptHealthProcessing: false });
        setStepIndex(Math.max(0, Math.min(parsed.step, 6)));
        setRestored(true);
      }
    } catch {
      /* defekter Entwurf wird ignoriert */
    }
  }, [isEdit, draftKey]);

  useEffect(() => {
    if (isEdit) return;
    try {
      localStorage.setItem(draftKey, JSON.stringify({ state, step: stepIndex }));
    } catch {
      /* Speicher voll oder deaktiviert */
    }
  }, [state, stepIndex, isEdit, draftKey]);

  const direction = state.primaryGoal ? goalDirection(state.primaryGoal, state.secondaryGoal) : "maintain";
  const steps: StepId[] = useMemo(
    () => (planMode ? ["goal", "training", "focus", "finish"] : ["goal", "body", "everyday", "training", "focus", "nutrition", "finish"]),
    [planMode],
  );
  const step = steps[stepIndex];
  // Vorschau mit derselben Logik wie beim Speichern; aktiviert wird erst nach Bestätigung.
  const preview = useMemo(() => {
    if (step !== "finish") return null;
    if (planMode) {
      const parsedPlan = planGeneratorSchema.safeParse(planPayload(state));
      if (!parsedPlan.success) return null;
      try {
        return generateTrainingPlan(parsedPlan.data).plan;
      } catch {
        return null;
      }
    }
    // Die Vorschau rechnet nur im Browser; gespeichert wird erst mit Einwilligung.
    const parsed = onboardingSchema.safeParse({ ...toPayload(state), acceptHealthProcessing: true });
    if (!parsed.success) return null;
    try {
      return computeSetup(parsed.data, new Date().getFullYear()).plan;
    } catch {
      return null;
    }
  }, [step, state, planMode]);
  const set = <K extends keyof WizardState>(k: K, v: WizardState[K]) => {
    setState((s) => ({ ...s, [k]: v }));
    setErrors((e) => ({ ...e, [k]: "" }));
  };

  function validateStep(id: StepId): boolean {
    const e: Record<string, string> = {};
    // Im Planmodus nur die Trainingsangaben prüfen (sonst greifen Ziel-/Ausstattungsregeln nicht, solange Körperdaten fehlen).
    const full = planMode ? planGeneratorSchema.safeParse(planPayload(state)) : onboardingSchema.safeParse({ ...toPayload(state), acceptHealthProcessing: true });
    const issues = full.success ? [] : full.error.issues;
    const fieldsByStep: Record<StepId, string[]> = {
      goal: ["primaryGoal", "secondaryGoal"],
      body: ["displayName", "birthYear", "sex", "heightCm", "weightKg", "bodyFatPct"],
      everyday: ["activityLevel", "avgDailySteps"],
      training: ["experience", "daysPerWeek", "sessionMinutes", "preferredWeekdays", "location", "equipment"],
      focus: ["priorities", "limitations", "excludedExerciseIds"],
      nutrition: ["ratePreference", "dietType", "allergies", "intolerances", "mealsPerDay"],
      finish: [],
    };
    for (const issue of issues) {
      const key = String(issue.path[0]);
      if (fieldsByStep[id].includes(key) && !e[key]) e[key] = friendly(key, issue.message);
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function next() {
    if (!validateStep(step)) return;
    setStepIndex((i) => Math.min(i + 1, steps.length - 1));
    window.scrollTo({ top: 0 });
  }

  function back() {
    setStepIndex((i) => Math.max(0, i - 1));
    setErrors({});
  }

  function submitPlan(activate: boolean) {
    setFormError(null);
    startTransition(async () => {
      const res = await createGeneratedPlan(planPayload(state), activate);
      if (res.ok) {
        router.push(activate ? "/training?updated=generated" : `/training/plans/${res.planId}?saved=1`);
        return;
      }
      setFormError(res.message);
      if (res.fieldErrors) setErrors(res.fieldErrors);
    });
  }

  /** Vorschlag als Entwurf in den Planeditor übernehmen; gespeichert wird erst dort. */
  function openInEditor() {
    if (!preview) return;
    try {
      localStorage.setItem(
        `${PLAN_DRAFT_KEY}:${userId}`,
        JSON.stringify({ name: generatedPlanName(preview.split, preview.days.length), days: generatedToManualDays(preview.days) }),
      );
    } catch {
      setFormError("Der Entwurf konnte auf diesem Gerät nicht abgelegt werden.");
      return;
    }
    router.push("/training/builder?entwurf=generator");
  }

  function submit(createPlan = true) {
    setFormError(null);
    if (!state.acceptHealthProcessing) {
      setErrors({ acceptHealthProcessing: "Bitte bestätige die Einwilligung." });
      return;
    }
    startTransition(async () => {
      const res = await completeOnboarding(toPayload(state), { createPlan });
      // Bei Erfolg leitet der Server um; hier landen nur Fehler.
      if (res?.error) {
        setFormError(res.error);
        if (res.fieldErrors) setErrors(res.fieldErrors);
      }
    });
  }

  return (
    <div className={planMode ? "mx-auto flex max-w-md flex-col" : "pt-safe pb-safe mx-auto flex min-h-dvh max-w-md flex-col px-5"}>
      <div className="flex items-center gap-3 py-4">
        {stepIndex > 0 ? (
          <button onClick={back} aria-label="Zurück" className="-ml-2 grid h-10 w-10 place-items-center rounded-full hover:bg-surface-2">
            <ArrowLeft className="h-5 w-5" />
          </button>
        ) : planMode ? (
          <Link href="/training/new" aria-label="Zurück zu „Neuer Plan“" className="-ml-2 grid h-10 w-10 place-items-center rounded-full hover:bg-surface-2">
            <ArrowLeft className="h-5 w-5" />
          </Link>
        ) : (
          <Wordmark className="text-lg" />
        )}
        {planMode ? <p className="text-[15px] font-semibold">Plan generieren</p> : null}
        <div className="ml-auto text-sm text-muted tabular" aria-live="polite">
          {stepIndex + 1} / {steps.length}
        </div>
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-surface-2" aria-hidden>
        <div className="h-full bg-primary transition-[width]" style={{ width: `${((stepIndex + 1) / steps.length) * 100}%` }} />
      </div>

      {restored && stepIndex > 0 ? (
        <Notice className="mt-4">Deine bisherigen Angaben wurden wiederhergestellt.</Notice>
      ) : null}

      <fieldset disabled={!ready} className="min-w-0 flex-1 py-6">
        {step === "goal" && (
          <StepFrame
            title="Was möchtest du erreichen?"
            subtitle={planMode ? "Das Ziel bestimmt Aufbau, Wiederholungsbereiche und Volumen des Plans. Dein Ernährungsziel bleibt unverändert." : "Dein Hauptziel bestimmt Training und Ernährung."}
          >
            <ChoiceList
              name="Hauptziel"
              options={GOALS.map((g) => opt(g, GOAL_LABELS_DE[g], GOAL_DESCRIPTIONS[g]))}
              value={state.primaryGoal ? [state.primaryGoal] : []}
              onChange={(v) => {
                set("primaryGoal", v[0] ?? null);
                if (state.secondaryGoal === v[0]) set("secondaryGoal", null);
              }}
            />
            <ErrorText msg={errors.primaryGoal} />
            {state.primaryGoal ? (
              <div className="mt-8">
                <p className="mb-3 text-sm font-medium">
                  Nebenziel <span className="font-normal text-muted">(optional)</span>
                </p>
                <ChipGroup
                  name="Nebenziel"
                  options={GOALS.filter((g) => g !== state.primaryGoal).map((g) => opt(g, GOAL_LABELS_DE[g]))}
                  value={state.secondaryGoal ? [state.secondaryGoal] : []}
                  onChange={(v) => set("secondaryGoal", v.filter((x) => x !== state.secondaryGoal)[0] ?? null)}
                />
              </div>
            ) : null}
          </StepFrame>
        )}

        {step === "body" && (
          <StepFrame title="Über dich" subtitle="Für die Berechnung deines Energiebedarfs.">
            <div className="space-y-5">
              <Field label="Wie sollen wir dich nennen?" htmlFor="displayName" error={errors.displayName}>
                <Input id="displayName" value={state.displayName} onChange={(e) => set("displayName", e.target.value)} autoComplete="given-name" maxLength={60} />
              </Field>
              <Field label="Geburtsjahr" htmlFor="birthYear" error={errors.birthYear}>
                <Input id="birthYear" inputMode="numeric" placeholder="z. B. 1995" value={state.birthYear} onChange={(e) => set("birthYear", e.target.value.replace(/\D/g, "").slice(0, 4))} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Größe (cm)" htmlFor="heightCm" error={errors.heightCm}>
                  <Input id="heightCm" inputMode="decimal" value={state.heightCm} onChange={(e) => set("heightCm", e.target.value)} />
                </Field>
                <Field label="Gewicht (kg)" htmlFor="weightKg" error={errors.weightKg}>
                  <Input id="weightKg" inputMode="decimal" value={state.weightKg} onChange={(e) => set("weightKg", e.target.value)} />
                </Field>
              </div>
              <Field label="Geschlecht" hint="Nur für die Grundumsatzformel. Ohne Angabe nutzen wir einen Mittelwert." optional>
                <Segmented
                  name="Geschlecht"
                  options={[opt("none", "Keine Angabe"), opt("female", "Weiblich"), opt("male", "Männlich")]}
                  value={state.sex ?? "none"}
                  onChange={(v) => set("sex", v === "none" ? null : (v as "male" | "female"))}
                />
              </Field>
              <Field label="Körperfettanteil (%)" htmlFor="bodyFatPct" hint="Nur angeben, wenn du ihn verlässlich kennst." error={errors.bodyFatPct} optional>
                <Input id="bodyFatPct" inputMode="decimal" value={state.bodyFatPct} onChange={(e) => set("bodyFatPct", e.target.value)} />
              </Field>
            </div>
          </StepFrame>
        )}

        {step === "everyday" && (
          <StepFrame title="Wie aktiv ist dein Alltag?" subtitle="Ohne dein geplantes Training – das rechnen wir separat.">
            <ChoiceList
              name="Aktivität im Alltag"
              options={(Object.keys(ACTIVITY_LABELS_DE) as ActivityLevel[]).map((a) => opt(a, ACTIVITY_LABELS_DE[a]))}
              value={state.activityLevel ? [state.activityLevel] : []}
              onChange={(v) => set("activityLevel", v[0] ?? null)}
            />
            <ErrorText msg={errors.activityLevel} />
            <div className="mt-6">
              <Field label="Durchschnittliche Schritte pro Tag" htmlFor="steps" hint="Falls bekannt, ersetzt das die Selbsteinschätzung." error={errors.avgDailySteps} optional>
                <Input id="steps" inputMode="numeric" value={state.avgDailySteps} onChange={(e) => set("avgDailySteps", e.target.value.replace(/\D/g, ""))} />
              </Field>
            </div>
          </StepFrame>
        )}

        {step === "training" && (
          <StepFrame title="Dein Training" subtitle="Daraus wählt Spotter den passenden Split.">
            <div className="space-y-6">
              <div>
                <p className="mb-3 text-sm font-medium">Erfahrung</p>
                <ChoiceList
                  name="Trainingserfahrung"
                  options={(Object.keys(EXPERIENCE_LABELS_DE) as Experience[]).map((x) => opt(x, EXPERIENCE_LABELS_DE[x]))}
                  value={state.experience ? [state.experience] : []}
                  onChange={(v) => set("experience", v[0] ?? null)}
                />
                <ErrorText msg={errors.experience} />
              </div>
              <Field label="Trainingstage pro Woche">
                <Segmented name="Trainingstage" options={[2, 3, 4, 5, 6].map((d) => opt(d, String(d)))} value={state.daysPerWeek} onChange={(v) => set("daysPerWeek", v)} />
              </Field>
              <Field label="Zeit pro Einheit">
                <Segmented
                  name="Zeit pro Einheit"
                  options={[30, 45, 60, 75, 90].map((m) => opt(m, `${m}′`))}
                  value={state.sessionMinutes}
                  onChange={(v) => set("sessionMinutes", v)}
                />
              </Field>
              <Field label="Bevorzugte Trainingstage" optional hint="Leer lassen, dann verteilt Spotter die Tage sinnvoll.">
                <ChipGroup name="Wochentage" options={WEEKDAY_SHORT_DE.map((d, i) => opt(i, d))} value={state.preferredWeekdays} onChange={(v) => set("preferredWeekdays", v)} />
              </Field>
              <Field label="Wo trainierst du?">
                <Segmented name="Trainingsort" options={[opt("gym", "Fitnessstudio"), opt("home", "Homegym")]} value={state.location} onChange={(v) => set("location", v)} />
              </Field>
              {state.location === "home" ? (
                <Field label="Verfügbares Equipment" error={errors.equipment}>
                  <ChipGroup name="Equipment" options={HOME_EQUIPMENT.map((e) => opt(e, EQUIPMENT_LABELS_DE[e]))} value={state.equipment} onChange={(v) => set("equipment", v)} />
                </Field>
              ) : null}
            </div>
          </StepFrame>
        )}

        {step === "focus" && (
          <StepFrame title="Deine Schwerpunkte" subtitle="Priorisierte Muskelgruppen erhalten mehr Volumen, höhere Frequenz und stehen am Anfang der Einheiten.">
            <div className="space-y-6">
              <Field label="Muskelgruppen priorisieren (bis zu 3)" optional>
                <ChipGroup name="Prioritäten" max={3} options={PRIORITY_GROUPS.map((g) => opt(g, PRIORITY_GROUP_LABELS_DE[g]))} value={state.priorities} onChange={(v) => set("priorities", v)} />
              </Field>
              <Field label="Bekannte Beschwerden oder Einschränkungen" optional hint="Spotter meidet Übungen, die diese Bereiche stark belasten. Das ersetzt keine ärztliche Abklärung.">
                <ChipGroup
                  name="Einschränkungen"
                  options={(Object.keys(JOINT_LABELS_DE) as Joint[]).map((j) => opt(j, JOINT_LABELS_DE[j]))}
                  value={state.limitations}
                  onChange={(v) => set("limitations", v)}
                />
              </Field>
              <ExercisePicker
                label="Übungen, die du nicht machen möchtest"
                value={state.excludedExerciseIds}
                onChange={(v) => set("excludedExerciseIds", v)}
                exclude={state.preferredExerciseIds}
              />
              <ExercisePicker
                label="Lieblingsübungen"
                value={state.preferredExerciseIds}
                onChange={(v) => set("preferredExerciseIds", v)}
                exclude={state.excludedExerciseIds}
              />
            </div>
          </StepFrame>
        )}

        {step === "nutrition" && (
          <StepFrame title="Ernährung" subtitle="Alles hier ist optional und jederzeit änderbar.">
            <div className="space-y-6">
              {direction === "loss" || direction === "gain" ? (
                <Field
                  label={direction === "loss" ? "Wie schnell möchtest du abnehmen?" : "Wie schnell möchtest du zunehmen?"}
                  hint={
                    direction === "loss"
                      ? "Langsamer erhält mehr Muskulatur und ist leichter durchzuhalten."
                      : "Langsamer bedeutet weniger Fettzunahme."
                  }
                >
                  <Segmented
                    name="Tempo"
                    options={[opt("slow", "Langsam"), opt("moderate", "Moderat"), opt("fast", "Zügig")]}
                    value={state.ratePreference}
                    onChange={(v) => set("ratePreference", v)}
                  />
                </Field>
              ) : null}
              <Field label="Ernährungsform">
                <Segmented
                  name="Ernährungsform"
                  options={[opt("omnivore", "Alles"), opt("pescetarian", "Pesce"), opt("vegetarian", "Vegetarisch"), opt("vegan", "Vegan")]}
                  value={state.dietType}
                  onChange={(v) => set("dietType", v)}
                />
              </Field>
              <Field label="Allergien" optional>
                <ChipGroup name="Allergien" options={ALLERGY_OPTIONS.map((a) => opt(a, a))} value={state.allergies} onChange={(v) => set("allergies", v)} />
              </Field>
              <Field label="Unverträglichkeiten" optional>
                <ChipGroup name="Unverträglichkeiten" options={INTOLERANCE_OPTIONS.map((a) => opt(a, a))} value={state.intolerances} onChange={(v) => set("intolerances", v)} />
              </Field>
              <Field label="Mahlzeiten pro Tag" optional>
                <Segmented
                  name="Mahlzeiten pro Tag"
                  options={[opt(0, "–"), opt(2, "2"), opt(3, "3"), opt(4, "4"), opt(5, "5+")]}
                  value={state.mealsPerDay ?? 0}
                  onChange={(v) => set("mealsPerDay", v === 0 ? null : v)}
                />
              </Field>
            </div>
          </StepFrame>
        )}

        {step === "finish" && planMode && (
          <StepFrame title="Dein neuer Plan" subtitle="Prüfe die Vorschau. Gespeichert wird erst, wenn du unten bestätigst; dein aktueller Plan und alle Trainings bleiben bis dahin unverändert.">
            <dl className="divide-y divide-border rounded-card bg-surface text-sm">
              <Summary k="Ziel" v={[state.primaryGoal && GOAL_LABELS_DE[state.primaryGoal], state.secondaryGoal && GOAL_LABELS_DE[state.secondaryGoal]].filter(Boolean).join(" + ")} />
              <Summary k="Training" v={`${state.daysPerWeek}× pro Woche, ${state.sessionMinutes} Minuten`} />
              <Summary k="Ort" v={state.location === "gym" ? "Fitnessstudio" : `Homegym (${state.equipment.map((e) => EQUIPMENT_LABELS_DE[e]).join(", ")})`} />
              <Summary k="Schwerpunkte" v={state.priorities.length ? state.priorities.map((p) => PRIORITY_GROUP_LABELS_DE[p]).join(", ") : "Ausgewogen"} />
            </dl>
            {preview ? (
              <div className="mt-6">
                <PlanPreview plan={preview} detailed />
              </div>
            ) : (
              <Notice tone="warning" className="mt-6">
                Mit diesen Angaben lässt sich kein gültiger Plan erstellen. Gehe zurück und passe Tage, Zeit oder Ausstattung an.
              </Notice>
            )}
            {formError ? (
              <Notice tone="danger" className="mt-4">
                {formError}
              </Notice>
            ) : null}
          </StepFrame>
        )}

        {step === "finish" && !planMode && (
          <StepFrame title={isEdit ? "Angaben speichern" : "Fast fertig"} subtitle={isEdit ? "Spotter erstellt daraus einen neuen Plan. Deine bisherigen Trainings bleiben unverändert." : "Spotter erstellt jetzt deinen Trainingsplan und deine Ernährungsziele."}>
            <dl className="divide-y divide-border rounded-card bg-surface text-sm">
              <Summary k="Ziel" v={[state.primaryGoal && GOAL_LABELS_DE[state.primaryGoal], state.secondaryGoal && GOAL_LABELS_DE[state.secondaryGoal]].filter(Boolean).join(" + ")} />
              <Summary k="Training" v={`${state.daysPerWeek}× pro Woche, ${state.sessionMinutes} Minuten`} />
              <Summary k="Ort" v={state.location === "gym" ? "Fitnessstudio" : `Homegym (${state.equipment.map((e) => EQUIPMENT_LABELS_DE[e]).join(", ")})`} />
              <Summary k="Schwerpunkte" v={state.priorities.length ? state.priorities.map((p) => PRIORITY_GROUP_LABELS_DE[p]).join(", ") : "Ausgewogen"} />
            </dl>
            {preview ? (
              <div className="mt-6">
                <PlanPreview plan={preview} />
                <p className="mt-2 text-[13px] text-muted">
                  {isEdit ? "Dein bisheriger Plan bleibt aktiv, bis du unten bestätigst. Danach kannst du den neuen Plan jederzeit selbst anpassen." : "Den Plan kannst du später jederzeit selbst anpassen."}
                </p>
              </div>
            ) : null}
            <label className="mt-6 flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--primary)]"
                checked={state.acceptHealthProcessing}
                onChange={(e) => set("acceptHealthProcessing", e.target.checked)}
              />
              <span className="text-muted">
                Ich willige ein, dass Spotter meine Angaben zu Körper, Training und Ernährung (Gesundheitsdaten) verarbeitet, um mir Pläne und Empfehlungen zu erstellen. Ich kann die Einwilligung jederzeit widerrufen und meine Daten löschen.
              </span>
            </label>
            <ErrorText msg={errors.acceptHealthProcessing} />
            {formError ? (
              <Notice tone="danger" className="mt-4">
                {formError}
                {Object.values(errors).filter(Boolean).length ? (
                  <ul className="mt-1 list-disc pl-5">
                    {Object.values(errors)
                      .filter(Boolean)
                      .map((m) => (
                        <li key={m}>{m}</li>
                      ))}
                  </ul>
                ) : null}
              </Notice>
            ) : null}
          </StepFrame>
        )}
      </fieldset>

      <div
        className={
          planMode
            ? "sticky bottom-[calc(var(--nav-h)+env(safe-area-inset-bottom))] -mx-4 bg-bg/95 px-4 pb-3 pt-3 backdrop-blur md:bottom-0"
            : "sticky bottom-0 -mx-5 bg-bg/95 px-5 pb-5 pt-3 backdrop-blur"
        }
      >
        {step === "finish" && planMode ? (
          <div className="grid gap-2">
            <Button size="lg" onClick={() => submitPlan(true)} disabled={pending || !ready || !preview}>
              {pending ? "Wird gespeichert …" : "Plan aktivieren"}
            </Button>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" onClick={() => submitPlan(false)} disabled={pending || !ready || !preview}>
                Nur speichern
              </Button>
              <Button variant="secondary" onClick={openInEditor} disabled={pending || !ready || !preview}>
                <PencilRuler className="h-4 w-4" /> Bearbeiten
              </Button>
            </div>
          </div>
        ) : step === "finish" ? (
          <>
            {keepPlanName && !isEdit ? (
              <>
                <Button size="lg" onClick={() => submit(false)} disabled={pending || !ready}>
                  {pending ? "Wird gespeichert …" : `Mit „${keepPlanName}“ starten`}
                </Button>
                <p className="mt-2 text-center text-[13px] text-muted">Dein importierter Plan bleibt aktiv. Einen Plan generieren lassen kannst du später unter Training.</p>
              </>
            ) : (
              <Button size="lg" onClick={() => submit(true)} disabled={pending || !ready}>
                {pending ? "Wird gespeichert …" : isEdit ? "Neuen Plan aktivieren" : "Plan erstellen"}
              </Button>
            )}
            {isEdit || keepPlanName ? null : (
              <button
                type="button"
                onClick={() => submit(false)}
                disabled={pending || !ready}
                className="mt-1 h-11 w-full rounded-xl text-sm font-medium text-muted hover:bg-surface-2 disabled:opacity-50"
              >
                Ohne Plan starten (eigenen Plan bauen, importieren oder frei trainieren)
              </button>
            )}
          </>
        ) : (
          <Button size="lg" onClick={next} disabled={!ready}>
            Weiter
          </Button>
        )}
      </div>
    </div>
  );
}

function friendly(key: string, message: string): string {
  const map: Record<string, string> = {
    primaryGoal: "Bitte wähle ein Hauptziel.",
    activityLevel: "Bitte wähle deine Alltagsaktivität.",
    experience: "Bitte wähle deine Trainingserfahrung.",
  };
  if (map[key] && /expected|Invalid/i.test(message)) return map[key];
  if (/expected number/i.test(message)) return "Bitte gib eine Zahl ein.";
  if (key === "birthYear" && /Too big|too big|<=/.test(message)) return `Spotter richtet sich derzeit an Erwachsene ab ${MIN_AGE} Jahren.`;
  return message;
}

function StepFrame({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {subtitle ? <p className="mt-1.5 text-[15px] text-muted">{subtitle}</p> : null}
      <div className="mt-6">{children}</div>
    </section>
  );
}

function ErrorText({ msg }: { msg?: string }) {
  if (!msg) return null;
  return (
    <p role="alert" className="mt-2 text-sm text-danger">
      {msg}
    </p>
  );
}

function Summary({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-4 px-4 py-3">
      <dt className="text-muted">{k}</dt>
      <dd className="text-right font-medium">{v || "–"}</dd>
    </div>
  );
}

function ExercisePicker({ label, value, onChange, exclude }: { label: string; value: string[]; onChange: (v: string[]) => void; exclude: string[] }) {
  const [q, setQ] = useState("");
  const results = useMemo(() => (q.trim().length >= 2 ? searchExercises(q, { limit: 30 }).filter((e) => !e.source && !value.includes(e.id) && !exclude.includes(e.id)).slice(0, 6) : []), [q, value, exclude]);
  return (
    <Field label={label} optional>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Übung suchen, z. B. Bankdrücken" className="pl-9" aria-label={`${label} suchen`} />
      </div>
      {results.length ? (
        <ul className="mt-2 overflow-hidden rounded-xl border border-border">
          {results.map((e) => (
            <li key={e.id}>
              <button
                type="button"
                className="w-full px-3 py-2.5 text-left text-sm hover:bg-surface-2"
                onClick={() => {
                  onChange([...value, e.id]);
                  setQ("");
                }}
              >
                {e.nameDe}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {value.length ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {value.map((id) => (
            <span key={id} className="inline-flex h-8 items-center gap-1 rounded-full bg-surface-2 pl-3 pr-1 text-sm">
              {getExercise(id)?.nameDe ?? id}
              <button type="button" aria-label="Entfernen" className="grid h-6 w-6 place-items-center rounded-full hover:bg-border" onClick={() => onChange(value.filter((x) => x !== id))}>
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          ))}
        </div>
      ) : null}
    </Field>
  );
}
