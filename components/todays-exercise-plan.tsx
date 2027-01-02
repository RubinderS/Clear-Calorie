'use client';

import {useEffect, useMemo, useState} from 'react';
import {useRouter} from 'next/navigation';
import {isToday} from 'date-fns';
import {Check, Play, Undo2, X} from 'lucide-react';
import {
  ExerciseLogFields,
  formatTimeInput,
  toLogPayload,
  toWorkValues,
  type WorkValues,
} from '@/components/exercise-detail-fields';
import {
  ExerciseAnimation,
  ExerciseAreaTag,
  ExerciseAreas,
  ExerciseHowTo,
} from '@/components/exercise-animation';
import {DaySwapControl} from '@/components/day-swap';
import {DOCK_STRIP} from '@/components/exercise-dock';
import {GoalNotes} from '@/components/goal-notes';
import {useOfflineState} from '@/components/offline-status';
import {SequenceTag} from '@/components/sequence-steps-field';
import {Button} from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {WorkoutSession, type WorkoutResult} from '@/components/workout-session';
import {
  useBigScreen,
  useBigScreenBack,
} from '@/components/workout-big-screen';
import {discardLog, postLog, type QueuedLog} from '@/lib/offline/outbox';
import {loadWorkoutVoice, unlockAudio} from '@/lib/workout-sound';
import {exerciseCatalog} from '@/lib/exercise-catalog';
import {
  formatExerciseDetail,
  isSequence,
  planProgress,
  setsOf,
  type ExerciseSet,
} from '@/lib/exercise';

/** Something logged today that isn't in today's plan. */
export type ExtraExercise = Parameters<typeof formatExerciseDetail>[0] & {
  id: string;
  name: string;
};

export type PlannedExercise = {
  id: string;
  name: string;
  type: string;
  durationMin: number | null;
  sets: number | null;
  reps: number | null;
  weight: number | null;
  setPlan: string | null;
  /** A sequence's steps, as stored. */
  steps?: string | null;
  tempoMs: number | null;
  notes: string | null;
  /** The built-in exercise it's linked to, which has an animation. */
  catalogId?: string | null;
  /** How a custom exercise uses its sides (see Sides in lib/workout). */
  sides?: string | null;
  /** Can stand in for a planned exercise, and isn't missed when skipped. */
  isOptional?: boolean | null;
  /** Sets from the latest time this goal was logged in the past week, if any. */
  lastTimeSets?: ExerciseSet[] | null;
};

/** What was actually done, where it differs from the goal. */
export type LogDetails = {
  exerciseSets?: ExerciseSet[];
};

const TICK_URL = '/api/exercise-goals/log';

/** The planned exercise this waiting log ticks off today, if it is one. */
function queuedGoalId({url, body, queuedAt, error}: QueuedLog) {
  if (url !== TICK_URL || error || !isToday(queuedAt)) return null;
  return (body as {goalId: string}).goalId;
}

export function usePlannedExerciseToggle(initialCompletedIds: string[]) {
  const router = useRouter();
  const [savedIds, setCompletedIds] = useState<Set<string>>(
    () => new Set(initialCompletedIds),
  );
  // The page stays open, so follow what the server says is done when it
  // changes, e.g. the plan after a day swap.
  const serverKey = initialCompletedIds.join();
  const [prevServerKey, setPrevServerKey] = useState(serverKey);
  if (serverKey !== prevServerKey) {
    setPrevServerKey(serverKey);
    setCompletedIds(new Set(initialCompletedIds));
  }
  // Ticked off without a connection, so the server doesn't know yet.
  const {logs} = useOfflineState();
  const completedIds = useMemo(
    () => new Set([...savedIds, ...logs.flatMap((log) => queuedGoalId(log) ?? [])]),
    [savedIds, logs],
  );
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function markCompleted(goalId: string, completed: boolean) {
    setCompletedIds((current) => {
      const next = new Set(current);
      if (completed) next.add(goalId);
      else next.delete(goalId);
      return next;
    });
  }

  async function toggle(
    goal: PlannedExercise,
    checked: boolean,
    details?: LogDetails,
  ) {
    setError(null);
    const queued = logs.find((log) => queuedGoalId(log) === goal.id);
    if (!checked && queued) {
      discardLog(queued.id);
      markCompleted(goal.id, false);
      return;
    }
    setPendingId(goal.id);
    try {
      const response = checked
        ? await postLog(TICK_URL, {goalId: goal.id, ...details}, goal.name)
        : await fetch(`${TICK_URL}?goalId=${goal.id}`, {method: 'DELETE'});
      if (response === 'queued') return;
      // 404 on untick means the log was already removed elsewhere
      if (response.ok || (!checked && response.status === 404)) {
        markCompleted(goal.id, checked);
        router.refresh();
        return;
      }
      const payload = await response.json().catch(() => null);
      setError(payload?.error ?? `Failed to update "${goal.name}"`);
    } catch {
      setError(`Failed to update "${goal.name}"`);
    } finally {
      setPendingId(null);
    }
  }

  return {completedIds, pendingId, error, toggle};
}

type TodaysExercisePlanProps = {
  goals: PlannedExercise[];
  /** Logged today besides the plan, listed as done. */
  extras: ExtraExercise[];
  completedIds: ReadonlySet<string>;
  pendingId: string | null;
  error: string | null;
  onToggle: (
    goal: PlannedExercise,
    checked: boolean,
    details?: LogDetails,
  ) => void;
  /** Opens the weekly plan. */
  onEditPlan: () => void;
};

/** What's left to do and what's done, or the workout or log review open over them. */
export function TodaysExercisePlan({
  goals,
  extras,
  completedIds,
  pendingId,
  error,
  onToggle,
  onEditPlan,
}: TodaysExercisePlanProps) {
  const [workout, setWorkout] = useState<{
    goal: PlannedExercise;
    /** Notes saved during the workout; the goal still holds the old ones. */
    notes?: string | null;
  } | null>(null);
  // Logs wait here so the user can correct what they did before saving.
  const [review, setReview] = useState<{
    goal: PlannedExercise;
    result?: WorkoutResult;
  } | null>(null);
  const big = useBigScreen();
  // Escape in a log review goes back to the plan; the
  // workout's own screens handle it while one is running.
  useBigScreenBack(review !== null && workout === null, () => setReview(null));
  // An exercise opens from the top, however far down the list it was.
  const open = workout !== null || review !== null;
  useEffect(() => {
    if (open) window.scrollTo(0, 0);
  }, [open]);
  const hasGoals = goals.length > 0;
  // Workouts wait for the voice before starting, so get it loading early.
  useEffect(() => {
    if (hasGoals) void loadWorkoutVoice();
  }, [hasGoals]);
  const progress = planProgress(goals, (goal) => completedIds.has(goal.id));
  const visibleGoals = goals.filter((goal) => !completedIds.has(goal.id));
  const plannedGoals = visibleGoals.filter((goal) => !goal.isOptional);
  const optionalGoals = visibleGoals.filter((goal) => goal.isOptional);
  const doneGoals = goals.filter((goal) => completedIds.has(goal.id));
  const nothingDone = doneGoals.length + extras.length === 0;

  if (workout) {
    // The goal with any notes saved during the workout.
    const current = () =>
      workout.notes === undefined
        ? workout.goal
        : {...workout.goal, notes: workout.notes};
    return (
      // On the big screen it fills the window, with room for the dock in its corner.
      <Card data-workout className={big ? `flex-1 ${DOCK_STRIP}` : undefined}>
        {/* Less padding on phones, so the whole workout fits on screen. */}
        <CardHeader className="max-md:p-4">
          <CardTitle className="truncate">{workout.goal.name}</CardTitle>
        </CardHeader>
        <CardContent className="max-md:px-4 max-md:pb-4">
          <WorkoutSession
            goal={workout.goal}
            onComplete={(result) => {
              setWorkout(null);
              setReview({goal: current(), result});
            }}
            onLogOnly={() => {
              setWorkout(null);
              setReview({goal: current()});
            }}
            onCancel={() => setWorkout(null)}
            onNotesSaved={(notes) =>
              setWorkout((current) => current && {...current, notes})
            }
          />
        </CardContent>
      </Card>
    );
  }

  if (review) {
    const entry = exerciseCatalog.get(review.goal.catalogId);
    return (
      <Card data-log-review className={big ? `flex-1 ${DOCK_STRIP}` : undefined}>
        <CardHeader>
          <CardTitle className="truncate">{review.goal.name}</CardTitle>
          <CardDescription>Check what you did, then log it</CardDescription>
        </CardHeader>
        {/* On desktop the animation sits beside the fields, as in a workout;
            stretched across the full width it shrank to a blurry strip. */}
        <CardContent className="space-y-6 md:grid md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:items-start md:gap-8 md:space-y-0">
          {/* Kept short on phones so the log fields stay in view below it. */}
          {entry && (
            <div className="space-y-2">
              <ExerciseAnimation
                entry={entry}
                className="mx-auto w-full max-w-sm md:max-w-none"
                maxHeightClassName={
                  big
                    ? '[&>*]:max-h-[calc((100dvh_-_12rem)/var(--big-zoom)_-_3rem)]'
                    : '[&>*]:max-h-[min(30vh,14rem)] md:[&>*]:max-h-[min(55vh,26rem)]'
                }
              />
              <ExerciseAreas entry={entry} className="text-center" />
            </div>
          )}
          <div className={entry ? 'space-y-6' : 'col-span-full space-y-6'}>
            <LogReview
              goal={review.goal}
              result={review.result}
              onConfirm={(details) => {
                setReview(null);
                onToggle(review.goal, true, details);
              }}
              onCancel={() => setReview(null)}
            />
            <GoalNotes goalId={review.goal.id} initialNotes={review.goal.notes} />
          </div>
        </CardContent>
      </Card>
    );
  }

  function startWorkout(goal: PlannedExercise) {
    // Every exercise opens a setup screen, whose Start makes the sound;
    // unlocking audio in this tap too keeps iOS happy.
    unlockAudio();
    setWorkout({goal});
  }

  function goalRow(goal: PlannedExercise) {
    const checked = completedIds.has(goal.id);
    return (
      <li
        key={goal.id}
        className="flex items-center rounded-xl border border-border/50 bg-muted/30 transition-colors hover:bg-muted/50"
      >
        {/* Start opens a setup screen with a guided workout or just logging
            it, so there's one way in; done rows have Undo instead. */}
        <div className="flex min-w-0 flex-1 items-start gap-3 p-3">
          <span className="min-w-0 flex-1">
            {/* Wraps rather than truncates: the How to and Start
                buttons leave little room for the name on phones. */}
            <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span
                className={
                  checked
                    ? 'wrap-break-word font-medium text-muted-foreground line-through'
                    : 'wrap-break-word font-medium'
                }
              >
                {goal.name}
              </span>
              {isSequence(goal) ? (
                <SequenceTag />
              ) : (
                <ExerciseAreaTag catalogId={goal.catalogId} />
              )}
            </span>
            <span className="block text-xs text-muted-foreground">
              {formatExerciseDetail(goal)}
            </span>
            {/* Hidden on phones, where the rows are already busy. */}
            {goal.notes && (
              <span className="mt-0.5 line-clamp-2 whitespace-pre-line text-xs text-muted-foreground max-md:hidden">
                {goal.notes}
              </span>
            )}
          </span>
        </div>
        <ExerciseHowTo catalogId={goal.catalogId} className="mr-1 shrink-0" compact />
        {checked ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="mr-3"
            aria-label={`Undo ${goal.name}`}
            disabled={pendingId === goal.id}
            onClick={() => onToggle(goal, false)}
          >
            <Undo2 />
            Undo
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mr-3"
            aria-label={`Start ${goal.name}`}
            disabled={pendingId === goal.id}
            onClick={() => startWorkout(goal)}
          >
            <Play />
            Start
          </Button>
        )}
      </li>
    );
  }

  return (
    // Beside each other where there's room, so a workout can be followed through.
    <div className="@container">
      <div className="grid items-start gap-6 @3xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>To do</CardTitle>
          </CardHeader>
          <CardContent>
            {progress.total === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nothing planned for today.{' '}
                <Button
                  type="button"
                  variant="link"
                  className="h-auto p-0"
                  onClick={onEditPlan}
                >
                  Plan your exercises
                </Button>
              </p>
            ) : plannedGoals.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                All planned exercises done.
              </p>
            ) : (
              <ul className="space-y-2">{plannedGoals.map(goalRow)}</ul>
            )}
            {optionalGoals.length > 0 && (
              <section aria-labelledby="optional-exercises" className="mt-4 space-y-2">
                <div>
                  <h3 id="optional-exercises" className="text-sm font-semibold">
                    Optional
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {progress.total > 0
                      ? 'Do one instead of a planned exercise, or as an extra'
                      : 'If you feel like doing something'}
                  </p>
                </div>
                <ul className="space-y-2">{optionalGoals.map(goalRow)}</ul>
              </section>
            )}
            <DaySwapControl className="mt-3" />
            {error && (
              <p role="alert" className="mt-3 text-sm text-red-500">
                {error}
              </p>
            )}
          </CardContent>
        </Card>
        <Card data-done-today className={nothingDone ? 'max-md:hidden' : undefined}>
          <CardHeader>
            <CardTitle>Done today</CardTitle>
            {doneGoals.length > 0 && (
              <CardDescription>Undo one to log it again</CardDescription>
            )}
          </CardHeader>
          <CardContent>
            {nothingDone ? (
              <p className="text-sm text-muted-foreground">Nothing done yet.</p>
            ) : (
              <ul className="space-y-2">
                {doneGoals.map(goalRow)}
                {extras.map((extra) => (
                  <li
                    key={extra.id}
                    className="rounded-xl border border-border/50 bg-muted/30 p-3"
                  >
                    <span className="block wrap-break-word font-medium text-muted-foreground line-through">
                      {extra.name}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {formatExerciseDetail(extra)} · Extra
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

/** Only what differs from the goal, which the server logs by default. */
function changedDetails(
  goal: PlannedExercise,
  values: WorkValues,
): LogDetails {
  const payload = toLogPayload(values);
  const changes: LogDetails = {};
  const planned = setsOf(goal);
  const asPlanned =
    payload.exerciseSets.length === planned.length &&
    payload.exerciseSets.every(
      (set, index) =>
        (set.reps ?? null) === (planned[index].reps ?? null) &&
        (set.durationSec ?? null) === (planned[index].durationSec ?? null) &&
        (set.weight ?? null) === (planned[index].weight ?? null),
    );
  if (!asPlanned) changes.exerciseSets = payload.exerciseSets;
  return changes;
}

/** The goal's work, with each set as done in a workout if there was one. */
function doneWork(planned: WorkValues, result?: WorkoutResult): WorkValues {
  if (!result?.sets.length) return planned;
  const {sets} = planned;
  return {
    // Extra sets keep the last planned set's weight.
    sets: result.sets.map((set, index) => ({
      ...('reps' in set
        ? {mode: 'reps' as const, reps: String(set.reps), time: ''}
        : {mode: 'time' as const, reps: '', time: formatTimeInput(set.durationSec)}),
      weight: (sets[index] ?? sets[sets.length - 1]).weight,
    })),
  };
}

function LogReview({
  goal,
  result,
  onConfirm,
  onCancel,
}: {
  goal: PlannedExercise;
  result?: WorkoutResult;
  onConfirm: (details: LogDetails) => void;
  onCancel: () => void;
}) {
  const [planned] = useState(() => toWorkValues(goal));
  const [stepNames] = useState(() =>
    isSequence(goal)
      ? setsOf(goal).map((set) => set.name ?? 'Exercise')
      : undefined,
  );
  const [values, setValues] = useState(() =>
    doneWork(planned, result),
  );

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onConfirm(changedDetails(goal, values));
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <ExerciseLogFields
        idPrefix={`log-${goal.id}`}
        value={values}
        onChange={setValues}
        stepNames={stepNames}
        lastTime={goal.lastTimeSets}
      />
      <Button type="submit" className="h-12 w-full">
        <Check />
        Done
      </Button>
      <div className="flex justify-center">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          <X />
          Cancel without logging
        </Button>
      </div>
    </form>
  );
}
