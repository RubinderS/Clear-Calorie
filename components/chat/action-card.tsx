'use client';

import * as React from 'react';
import {useRouter} from 'next/navigation';
import {format, isToday, isYesterday, parseISO} from 'date-fns';
import {
  AlertTriangle,
  ArrowRight,
  Apple,
  CalendarDays,
  Check,
  Dumbbell,
  Link2,
  Ruler,
  Scale,
  Utensils,
} from 'lucide-react';
import {FoodBasisBadge} from '@/components/food-basis-badge';
import {Button} from '@/components/ui/button';
import {formatMetricValue, metricEntrySchema} from '@/lib/body-metrics';
import {formatExerciseDetail, type ExerciseSet} from '@/lib/exercise';
import {
  catalogLinksSchema,
  planChangeRows,
  planChangeSchema,
  type StoredPlanChange,
} from '@/lib/chat/plan-change';
import type {ChatActionStatus, ChatActionView} from '@/lib/chat/view';
import {cn} from '@/lib/utils';

const KIND = {
  food: {icon: Utensils, label: 'Log food'},
  saved_food: {icon: Apple, label: 'Add to your foods'},
  exercise: {icon: Dumbbell, label: 'Log exercise'},
  planned: {icon: Dumbbell, label: 'Tick off planned exercise'},
  weight: {icon: Scale, label: 'Log weight'},
  metric: {icon: Ruler, label: 'Log measurement'},
  plan: {icon: CalendarDays, label: 'Change plan'},
  links: {icon: Link2, label: 'Match to built-in exercises'},
} as const;

const PLAN_LABEL = {
  add: 'Add to plan',
  update: 'Change plan',
  remove: 'Delete from plan',
} as const;

/** The confirm button says what it does, then what it's doing, then what it did. */
type ConfirmText = {verb: string; busy: string; done: string};
const LOG_CONFIRM: ConfirmText = {verb: 'Log', busy: 'Logging…', done: 'Logged'};
const SAVED_FOOD_CONFIRM: ConfirmText = {verb: 'Add', busy: 'Adding…', done: 'Added to your foods'};
const PLAN_CONFIRM: Record<StoredPlanChange['operation'], ConfirmText> = {
  add: {verb: 'Add', busy: 'Adding…', done: 'Added to plan'},
  update: {verb: 'Update', busy: 'Updating…', done: 'Plan updated'},
  remove: {verb: 'Delete', busy: 'Deleting…', done: 'Deleted from plan'},
};
const LINKS_CONFIRM: ConfirmText = {verb: 'Link', busy: 'Linking…', done: 'Plan updated'};
// A plan change that can't be read still confirms as one.
const PLAN_FALLBACK: ConfirmText = {verb: 'Confirm', busy: 'Saving…', done: 'Plan updated'};

function planChangeOf(action: ChatActionView): StoredPlanChange | null {
  if (action.kind !== 'plan') return null;
  const parsed = planChangeSchema.safeParse(action.entry);
  return parsed.success ? parsed.data : null;
}

function PlanSummary({change}: {change: StoredPlanChange}) {
  const name = (change.operation === 'remove' ? change.before : change.goal).name;
  return (
    <>
      <p className="font-medium">{name}</p>
      <dl className="mt-1 space-y-0.5 text-sm">
        {planChangeRows(change).map((row) =>
          row.lines ? (
            <div key={row.label}>
              <dt className="text-muted-foreground">
                {row.label}
                {row.before !== undefined && ' (changed)'}:
              </dt>
              <dd>
                <ul className="mt-0.5 space-y-0.5 border-l-2 pl-2">
                  {row.lines.map((line, index) => (
                    <li
                      key={index}
                      className={cn(
                        line.startsWith('Break') && 'text-muted-foreground',
                      )}
                    >
                      {line}
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
          ) : (
            <div
              key={row.label}
              className="flex flex-wrap items-baseline gap-x-1.5"
            >
              <dt className="text-muted-foreground">{row.label}:</dt>
              <dd className="flex flex-wrap items-baseline gap-x-1.5">
                {row.before !== undefined && (
                  <>
                    <span className="text-muted-foreground line-through">
                      {row.before}
                    </span>
                    <ArrowRight
                      aria-label="to"
                      className="size-3.5 self-center"
                    />
                  </>
                )}
                <span
                  className={cn(
                    change.operation === 'remove' && 'text-muted-foreground',
                  )}
                >
                  {row.after}
                </span>
              </dd>
            </div>
          ),
        )}
      </dl>
      {change.operation === 'remove' && (
        <p className="mt-2 text-sm text-muted-foreground">
          Removed from your plan from today on. Past days keep it.
        </p>
      )}
    </>
  );
}

function LinksSummary({action}: {action: ChatActionView}) {
  const parsed = catalogLinksSchema.safeParse(action.entry);
  if (!parsed.success) {
    return <p className="text-sm text-muted-foreground">These changes can&apos;t be shown.</p>;
  }
  return (
    <>
      <ul className="space-y-0.5 text-sm">
        {parsed.data.links.map((link) => (
          <li key={link.goalId} className="flex flex-wrap items-baseline gap-x-1.5">
            <span className="text-muted-foreground line-through">{link.before}</span>
            <ArrowRight aria-label="to" className="size-3.5 self-center" />
            <span className="font-medium">{link.name}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-sm text-muted-foreground">
        Renamed in your plan to show how-to animations. Sets and days stay the same.
      </p>
    </>
  );
}

const num = (value: unknown) => (typeof value === 'number' ? value : 0);

/**
 * The day a log entry is for, with its time when given; for plan changes and
 * older entries without one, the day it was proposed.
 */
function cardDay(action: ChatActionView) {
  const day = action.date ? parseISO(action.date) : new Date(action.createdAt);
  const label = isToday(day)
    ? 'today'
    : isYesterday(day)
      ? 'yesterday'
      : format(day, 'EEE d MMM');
  return action.time ? `${label} ${action.time}` : label;
}

function Summary({action}: {action: ChatActionView}) {
  const entry = action.entry;
  if (action.kind === 'plan') {
    const change = planChangeOf(action);
    return change ? (
      <PlanSummary change={change} />
    ) : (
      <p className="text-sm text-muted-foreground">This plan change can&apos;t be shown.</p>
    );
  }
  if (action.kind === 'links') return <LinksSummary action={action} />;
  if (action.kind === 'food' || action.kind === 'saved_food') {
    const alert = entry.healthAlert as {level: string; message: string} | null | undefined;
    return (
      <>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="font-medium">{String(entry.name ?? '')}</p>
          {action.kind === 'saved_food' && <FoodBasisBadge per100g={entry.per100g === true} />}
        </div>
        <p className="text-sm text-muted-foreground">
          {Math.round(num(entry.calories))} kcal · P {num(entry.protein)}g · C {num(entry.carbs)}g · F{' '}
          {num(entry.fat)}g (sat {num(entry.saturatedFat)}g)
        </p>
        {alert?.message && (
          <p
            className={cn(
              'mt-2 flex items-start gap-1.5 text-sm',
              alert.level === 'avoid' ? 'text-destructive' : 'text-amber-600 dark:text-amber-400',
            )}
          >
            <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
            {alert.message}
          </p>
        )}
      </>
    );
  }
  if (action.kind === 'metric') {
    const parsed = metricEntrySchema.safeParse(entry);
    return parsed.success ? (
      <p className="font-medium">
        {parsed.data.label}: {formatMetricValue(parsed.data.value, parsed.data)}
      </p>
    ) : (
      <p className="text-sm text-muted-foreground">This measurement can&apos;t be shown.</p>
    );
  }
  if (action.kind === 'exercise' || action.kind === 'planned') {
    const detail = formatExerciseDetail({
      type: String(entry.type ?? 'TIME'),
      durationMin: entry.durationMin as number | undefined,
      sets: entry.sets as number | undefined,
      reps: entry.reps as number | undefined,
      weight: entry.weight as number | undefined,
      exerciseSets: entry.exerciseSets as ExerciseSet[] | undefined,
    });
    return (
      <>
        <p className="font-medium">{String(entry.name ?? '')}</p>
        <p className="text-sm text-muted-foreground">
          {detail}
          {entry.weight ? ' kg' : ''}
        </p>
      </>
    );
  }
  return <p className="font-medium">{num(entry.weight)} kg</p>;
}

/** A log entry, saved food or plan change the coach proposed, with a button to do it and Dismiss. */
export function ActionCard({
  action,
  onStatusChange,
}: {
  action: ChatActionView;
  onStatusChange: (id: string, status: ChatActionStatus) => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<'confirm' | 'dismiss' | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const {icon: Icon, label: kindLabel} = KIND[action.kind] ?? KIND.food;
  const planChange = planChangeOf(action);
  const label = planChange
    ? planChange.operation === 'add' && 'steps' in planChange.goal
      ? 'Add sequence to plan'
      : PLAN_LABEL[planChange.operation]
    : kindLabel;
  const confirm =
    action.kind === 'links'
      ? LINKS_CONFIRM
      : action.kind === 'plan'
        ? planChange
          ? PLAN_CONFIRM[planChange.operation]
          : PLAN_FALLBACK
        : action.kind === 'saved_food'
          ? SAVED_FOOD_CONFIRM
          : LOG_CONFIRM;

  async function decide(decision: 'confirm' | 'dismiss') {
    setBusy(decision);
    setError(null);
    try {
      const response = await fetch(`/api/chat/actions/${action.id}`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({decision}),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setError(data?.error ?? 'Something went wrong. Please try again.');
        return;
      }
      onStatusChange(action.id, data.status);
      // Show the new entry on the page behind the chat.
      if (data.status === 'confirmed') router.refresh();
    } catch {
      setError('Something went wrong. Please try again.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div
      className={cn(
        'rounded-2xl border bg-card p-4 shadow-sm',
        action.status === 'dismissed' && 'opacity-60',
      )}
      data-testid="chat-action"
    >
      <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <Icon aria-hidden className="size-4" />
        {label}
        {/* A saved food isn't eaten on any day. */}
        {action.kind !== 'saved_food' && (
          <span className="font-normal normal-case tracking-normal">
            · {cardDay(action)}
          </span>
        )}
      </div>
      <Summary action={action} />
      {action.note && (
        <p className="mt-2 text-xs text-muted-foreground">{action.note}</p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="mt-3">
        {action.status === 'pending' ? (
          <div className="flex gap-2">
            <Button
              type="button"
              variant={planChange?.operation === 'remove' ? 'destructive' : 'default'}
              className="h-11 flex-1"
              disabled={busy !== null}
              onClick={() => decide('confirm')}
            >
              {busy === 'confirm' ? confirm.busy : confirm.verb}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11 flex-1"
              disabled={busy !== null}
              onClick={() => decide('dismiss')}
            >
              Dismiss
            </Button>
          </div>
        ) : action.status === 'confirmed' ? (
          <p className="flex items-center gap-1.5 text-sm font-medium text-emerald-600 dark:text-emerald-400">
            <Check aria-hidden className="size-4" /> {confirm.done}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">Dismissed</p>
        )}
      </div>
    </div>
  );
}
