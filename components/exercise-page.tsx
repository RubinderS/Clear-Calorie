'use client';

import {useState, type CSSProperties} from 'react';
import Link from 'next/link';
import {CalendarDays, List, Plus} from 'lucide-react';
import {ExerciseDock} from '@/components/exercise-dock';
import {ExerciseForm} from '@/components/exercise-form';
import {ExerciseGoalsForm} from '@/components/exercise-goals-form';
import {
  TodaysExercisePlan,
  usePlannedExerciseToggle,
  type ExtraExercise,
  type PlannedExercise,
} from '@/components/todays-exercise-plan';
import {Button} from '@/components/ui/button';
import {Dialog} from '@/components/ui/dialog';
import {
  BIG_SCREEN_FRAME,
  BigScreenProvider,
  useBigScreenZoom,
  useIsDesktop,
} from '@/components/workout-big-screen';
import type {ExerciseGoal} from '@/lib/data/types';
import {dayFocus} from '@/lib/day-focus';
import {goalCatalogIds, planProgress} from '@/lib/exercise';
import {cn} from '@/lib/utils';

type ExercisePageProps = {
  goals: (PlannedExercise & {completed: boolean})[];
  extras: ExtraExercise[];
  /** Every planned exercise, edited in the weekly plan pop-up. */
  weeklyPlan: ExerciseGoal[];
  defaultPlanOpen?: boolean;
};

const keepSize = () => {};

/**
 * Fills the window below the site's menu, and over it once an exercise is open.
 * Layered under the menu, so its drop-downs open over the page.
 */
const PAGE_FRAME =
  'z-40 top-16 h-[calc(100dvh-4rem)] has-data-log-review:top-0 has-data-log-review:h-dvh has-data-workout:top-0 has-data-workout:h-dvh';

/**
 * Today's exercise, from the plan through each workout and its log, with the
 * weekly plan and anything extra in pop-ups. On desktop it's always the big
 * screen, so it can be followed from across the room; phones get the same in
 * the normal page.
 */
export function ExercisePage({
  goals,
  extras,
  weeklyPlan,
  defaultPlanOpen = false,
}: ExercisePageProps) {
  const [popUp, setPopUp] = useState<'extra' | 'plan' | null>(
    defaultPlanOpen ? 'plan' : null,
  );
  const closePopUp = () => setPopUp(null);
  const plan = usePlannedExerciseToggle(
    goals.filter((goal) => goal.completed).map((goal) => goal.id),
  );
  const big = useIsDesktop();
  const zoomStyle = useBigScreenZoom(big);
  const progress = planProgress(goals, (goal) => plan.completedIds.has(goal.id));
  const focus = dayFocus(
    goals.filter((goal) => !goal.isOptional).map(goalCatalogIds),
  );

  return (
    <BigScreenProvider value={{big, setBig: keepSize, fixed: true}}>
      <div
        data-exercise-page
        data-big-screen={big || undefined}
        className={cn('group', big && [BIG_SCREEN_FRAME, PAGE_FRAME])}
        // The dock, outside the zoom, places itself by it (see ExerciseDock).
        style={zoomStyle && ({'--big-zoom': zoomStyle.zoom} as CSSProperties)}
      >
        {/* On the big screen a workout or log fills the window, keeping the
            dock inside its card; the plan leaves room below for the dock. */}
        <div
          className={cn(
            'space-y-6',
            big &&
              'flex flex-col gap-4 space-y-0 p-6 pb-20 has-data-log-review:min-h-[calc(100dvh/var(--big-zoom))] has-data-log-review:pb-6 has-data-workout:min-h-[calc(100dvh/var(--big-zoom))] has-data-workout:pb-6',
          )}
          style={zoomStyle}
        >
          {/* An open exercise has the page to itself. */}
          <div className="flex flex-wrap items-center gap-2 group-has-data-log-review:hidden group-has-data-workout:hidden">
            <div className="mr-auto max-sm:basis-full">
              <h1 className="text-xl font-bold">
                {progress.total > 0 ? (focus ?? "Today's plan") : 'Exercise'}
              </h1>
              {progress.total > 0 && (
                <p className="text-sm text-muted-foreground">
                  {progress.done} of {progress.total} done
                </p>
              )}
            </div>
            <Button variant="outline" size="sm" onClick={() => setPopUp('extra')}>
              <Plus />
              Add extra
            </Button>
            <Button variant="outline" size="sm" onClick={() => setPopUp('plan')}>
              <CalendarDays />
              Weekly plan
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link href="/logs?tab=exercise">
                <List />
                View logs
              </Link>
            </Button>
          </div>
          <TodaysExercisePlan
            goals={goals}
            extras={extras}
            completedIds={plan.completedIds}
            pendingId={plan.pendingId}
            error={plan.error}
            onToggle={plan.toggle}
            onEditPlan={() => setPopUp('plan')}
          />
        </div>
        <ExerciseDock big={big} inCard />
        <Dialog
          open={popUp === 'extra'}
          onClose={closePopUp}
          label="Add extra"
        >
          <ExerciseForm
            // Once ticked off, a planned exercise can be logged again as an extra.
            plannedNames={goals
              .filter((goal) => !plan.completedIds.has(goal.id))
              .map((goal) => goal.name)}
            onLogCreated={closePopUp}
          />
        </Dialog>
        <Dialog
          open={popUp === 'plan'}
          onClose={closePopUp}
          label="Weekly plan"
          className="md:max-w-3xl lg:max-w-4xl"
        >
          <ExerciseGoalsForm goals={weeklyPlan} />
        </Dialog>
      </div>
    </BigScreenProvider>
  );
}
