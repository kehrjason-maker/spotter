import { z } from "zod";
import { SET_TYPES } from "@/lib/domain/workout/sets";

/** Server-seitige Prüfung eines vom Client gesendeten Workout-Stands. */
const uuid = z.uuid();
const iso = z.iso.datetime({ offset: true });

const set = z.object({
  id: uuid,
  type: z.enum(SET_TYPES),
  weightKg: z.number().min(0).max(1000).nullable(),
  reps: z.number().int().min(0).max(200).nullable(),
  rir: z.number().min(0).max(10).nullable(),
  durationSeconds: z.number().int().min(0).max(3600).nullable().optional(),
  completedAt: iso.nullable(),
});

const plan = z
  .object({
    sets: z.number().int().min(1).max(10),
    repMin: z.number().int().min(1).max(100),
    repMax: z.number().int().min(1).max(100),
    targetRir: z.number().min(0).max(5).nullable(),
    restSeconds: z.number().int().min(0).max(900),
  })
  .nullable();

const exercise = z.object({
  id: uuid,
  exerciseId: z.string().min(1).max(80),
  plannedExerciseId: uuid.nullable(),
  plan,
  skipped: z.boolean(),
  supersetGroup: z.string().max(64).nullable().default(null),
  notes: z.string().max(1000),
  sets: z.array(set).max(30),
});

export const workoutSnapshotSchema = z
  .object({
    id: uuid,
    name: z.string().min(1).max(120),
    planVersionId: uuid.nullable(),
    trainingDayId: uuid.nullable(),
    isSpontaneous: z.boolean(),
    scheduledDate: z.iso.date().nullable(),
    startedAt: iso,
    finishedAt: iso.nullable(),
    abortedByUser: z.boolean(),
    notes: z.string().max(2000),
    pausedSeconds: z.number().int().min(0).max(86400).default(0),
    pausedAt: iso.nullable().default(null),
    updatedAt: iso,
    exercises: z.array(exercise).max(40),
  })
  .refine((w) => !w.finishedAt || w.finishedAt >= w.startedAt, { message: "Ende vor Beginn" })
  .refine((w) => !w.finishedAt || !w.pausedAt, { message: "Beendetes Training kann nicht pausiert sein" })
  .refine((w) => !w.pausedAt || w.pausedAt >= w.startedAt, { message: "Pause vor Beginn" });

export type WorkoutSnapshot = z.infer<typeof workoutSnapshotSchema>;
