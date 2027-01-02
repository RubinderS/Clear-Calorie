import {NextResponse} from 'next/server';
import {getServerSession} from 'next-auth/next';
import {z} from 'zod';
import {authOptions} from '@/lib/auth-options';
import {
  exerciseSetsSchema,
  isSequence,
  setsOf,
  toExerciseFields,
  toSetRows,
  type ExerciseSet,
} from '@/lib/exercise';
import {isUniqueViolation} from '@/lib/data/errors';
import {findExerciseGoal} from '@/lib/data/exercise-goals';
import {
  createExerciseLog,
  deleteGoalTick,
  findGoalTick,
} from '@/lib/data/exercise-logs';
import {getPlannedExerciseGoals} from '@/lib/exercise-plan';
import {readLogHeaders} from '@/lib/offline/log-headers';
import {getDateOf, getTodayDate, getUserTimeZone} from '@/lib/timezone';

// Details override the goal's when the user changed them before logging, e.g.
// a heavier last set. durationMin is the older way to change a single timed set.
const tickSchema = z.object({
  goalId: z.string().min(1),
  exerciseSets: exerciseSetsSchema.optional(),
  durationMin: z.number().int().min(1).optional(),
});

/** The goal's sets, with a single timed set's time changed if asked. */
function plannedSetsWith(
  planned: ExerciseSet[],
  durationMin: number | undefined,
): ExerciseSet[] {
  const [only] = planned;
  if (durationMin === undefined || planned.length !== 1 || only.reps != null) {
    return planned;
  }
  return [{...only, durationSec: durationMin * 60}];
}

/**
 * Ticks off a planned exercise by logging it from the goal: for today, or for
 * the day it was ticked when that was offline.
 */
export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }
  const userId = session.user.id;

  try {
    const parsed = tickSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({error: 'Invalid input'}, {status: 400});
    }
    const {goalId, exerciseSets, durationMin} = parsed.data;

    const goal = await findExerciseGoal(userId, goalId);
    if (!goal) {
      return NextResponse.json({error: 'Goal not found'}, {status: 404});
    }

    const timeZone = await getUserTimeZone();
    const {loggedAt} = readLogHeaders(request.headers);
    const goalDate = loggedAt ? getDateOf(loggedAt, timeZone) : getTodayDate(timeZone);
    // That day's plan, after any day swaps in its week.
    const planned = await getPlannedExerciseGoals(userId, timeZone, goalDate);
    if (!planned.some((today) => today.id === goal.id)) {
      return NextResponse.json(
        {error: 'This exercise is not planned for today'},
        {status: 400},
      );
    }

    const plannedSets = setsOf(goal);
    // A sequence's sets are labelled from its steps, never by the client.
    const sets = (exerciseSets ?? plannedSetsWith(plannedSets, durationMin)).map(
      (set, index) =>
        isSequence(goal)
          ? {
              ...set,
              name: plannedSets[index]?.name ?? null,
              catalogId: plannedSets[index]?.catalogId ?? null,
            }
          : set,
    );
    const fields = toExerciseFields(sets);
    try {
      const entry = await createExerciseLog({
        userId,
        exerciseGoalId: goalId,
        goalDate,
        loggedAt,
        name: goal.name,
        catalogId: goal.catalogId,
        ...fields,
        durationMin: fields.durationMin ?? 0,
        exerciseSets: toSetRows(sets),
      });
      return NextResponse.json(entry, {status: 201});
    } catch (error) {
      if (isUniqueViolation(error)) {
        const existing = await findGoalTick(goalId, goalDate);
        return NextResponse.json(existing);
      }
      throw error;
    }
  } catch {
    return NextResponse.json(
      {error: 'Failed to log planned exercise'},
      {status: 500},
    );
  }
}

/** Unticks a planned exercise by removing today's log created from it. */
export async function DELETE(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }

  const goalId = new URL(request.url).searchParams.get('goalId');
  if (!goalId) {
    return NextResponse.json({error: 'Goal ID is required'}, {status: 400});
  }

  const deleted = await deleteGoalTick(
    session.user.id,
    goalId,
    getTodayDate(await getUserTimeZone()),
  );

  if (!deleted) {
    return NextResponse.json({error: 'Entry not found'}, {status: 404});
  }

  return new NextResponse(null, {status: 204});
}
