import type {ReactNode} from 'react';
import {Progress} from '@/components/ui/progress';
import {ProgressRing} from '@/components/ui/progress-ring';
import {cn} from '@/lib/utils';
import {getGoalProgress, roundNumber} from '@/lib/decimal';

interface Nutrient {
  label: string;
  value: number;
  goal: number;
  unit: string;
  // Text color class (e.g. `text-purple-500`); bars paint with currentColor.
  colorClassName: string;
  /** Something to reach, like protein, so passing the goal is good. */
  isTarget?: boolean;
}

interface MacroItem extends Nutrient {
  /** A part of this macro with a limit of its own, e.g. saturated fat. */
  part?: Nutrient;
}

interface CalorieTotals {
  eaten: number;
  goal: number;
}

interface NutritionProgressProps {
  calories: CalorieTotals;
  macros: MacroItem[];
  /** Shown under the calories, e.g. a link to set a goal. */
  calorieNote?: ReactNode;
}

const OVER_CLASS = 'text-red-600 dark:text-red-400';
const REACHED_CLASS = 'text-green-700 dark:text-green-400';

/** Today's calories as one ring, with a bar per macro beside it. */
export function NutritionProgress({
  calories,
  macros,
  calorieNote,
}: NutritionProgressProps) {
  return (
    <div className="@container">
      <div className="grid items-center gap-6 @md:grid-cols-[auto_1fr] @md:gap-10">
        <CalorieSummary {...calories} note={calorieNote} />
        <ul className="space-y-4">
          {macros.map((item) => (
            <li key={item.label} className="space-y-3">
              <NutrientBar item={item} />
              {item.part && (
                <div className="border-l-2 border-border/50 pl-3">
                  <NutrientBar item={item.part} small />
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const numberFormat = new Intl.NumberFormat('en-US', {maximumFractionDigits: 1});

// Shown to at most one decimal place; the math stays exact.
function formatAmount(value: number | string) {
  return numberFormat.format(roundNumber(value, 1));
}

function CalorieSummary({
  eaten,
  goal,
  note,
}: CalorieTotals & {note?: ReactNode}) {
  const {percent, isOver, remaining} = getGoalProgress(eaten, goal);

  return (
    <div
      data-nutrient="Calories"
      className="flex flex-col items-center gap-2 text-center"
    >
      <ProgressRing
        value={percent}
        strokeWidth={6}
        className="size-40 sm:size-44"
        indicatorClassName={isOver ? OVER_CLASS : 'text-primary'}
      >
        <span
          data-remaining
          className={cn(
            'text-3xl font-bold tabular-nums sm:text-4xl',
            isOver && OVER_CLASS,
          )}
        >
          {formatAmount(remaining)}
        </span>
        <span data-caption className="text-sm text-muted-foreground">
          {isOver ? 'kcal over goal' : 'kcal left'}
        </span>
      </ProgressRing>
      <p data-amount className="text-sm text-muted-foreground">
        {formatAmount(eaten)} of {formatAmount(goal)} kcal eaten
      </p>
      {note}
    </div>
  );
}

function NutrientBar({item, small}: {item: Nutrient; small?: boolean}) {
  const {label, value, goal, unit, colorClassName, isTarget} = item;
  const {percent, isOver, remaining} = getGoalProgress(value, goal);
  const isReached = isTarget && goal > 0 && value >= goal;
  const isTooMuch = isOver && !isTarget;

  return (
    <div data-nutrient={label} className={small ? 'space-y-1' : 'space-y-1.5'}>
      <div
        className={cn(
          'flex flex-wrap items-baseline justify-between gap-x-3',
          small ? 'text-xs' : 'text-sm',
        )}
      >
        <span className={small ? 'text-muted-foreground' : 'font-medium'}>
          {label}
        </span>
        <span className="tabular-nums text-muted-foreground">
          {(isReached || isTooMuch) && (
            <>
              <span
                data-status
                className={cn(
                  'font-medium',
                  isReached ? REACHED_CLASS : OVER_CLASS,
                )}
              >
                {isReached
                  ? 'Goal reached'
                  : `${formatAmount(remaining)} ${unit} over`}
              </span>
              {' · '}
            </>
          )}
          <span data-amount>
            <span className="font-medium text-foreground">
              {formatAmount(value)}
            </span>{' '}
            of {formatAmount(goal)} {unit}
          </span>
        </span>
      </div>
      <Progress
        value={percent}
        className={small ? 'h-1.5' : undefined}
        indicatorClassName={cn(
          'bg-current',
          isTooMuch ? OVER_CLASS : colorClassName,
        )}
      />
    </div>
  );
}
