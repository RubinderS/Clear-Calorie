import type {ReactNode} from 'react';
import Link from 'next/link';
import {Check} from 'lucide-react';
import {LogButton} from '@/components/quick-log';
import {Button} from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {cn} from '@/lib/utils';

interface GettingStartedProps {
  hasGoals: boolean;
  hasPlan: boolean;
  /** The calorie goal in use, a default until the user sets their own. */
  calorieGoal: number;
  aiEnabled?: boolean;
}

/** First steps for a new user, shown until they've logged any food. */
export function GettingStarted({
  hasGoals,
  hasPlan,
  calorieGoal,
  aiEnabled,
}: GettingStartedProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Get started</CardTitle>
        <CardDescription>Three steps to set up your dashboard</CardDescription>
      </CardHeader>
      <CardContent>
        <ol className="grid gap-5 md:grid-cols-3 md:gap-6">
          <Step
            number={1}
            title="Set your daily goals"
            detail={
              hasGoals
                ? `Your goal is ${calorieGoal.toLocaleString('en-US')} kcal a day.`
                : `You're on a default of ${calorieGoal.toLocaleString('en-US')} kcal a day.`
            }
            done={hasGoals}
          >
            <Button asChild variant="outline" size="sm">
              <Link href="/profile">Set goals</Link>
            </Button>
          </Step>
          <Step
            number={2}
            title="Log what you eat"
            detail="Your calories and macros fill in as you go."
          >
            <LogButton
              panel="food"
              variant="outline"
              size="sm"
              aiEnabled={aiEnabled}
              showLogsLink
            >
              Log your first meal
            </LogButton>
          </Step>
          <Step
            number={3}
            title="Plan your workouts"
            detail={
              hasPlan
                ? 'Your weekly plan is ready.'
                : 'Pick exercises for each day of the week.'
            }
            done={hasPlan}
          >
            <Button asChild variant="outline" size="sm">
              <Link href="/exercise?plan">Make a plan</Link>
            </Button>
          </Step>
        </ol>
      </CardContent>
    </Card>
  );
}

function Step({
  number,
  title,
  detail,
  done = false,
  children,
}: {
  number: number;
  title: string;
  detail: string;
  done?: boolean;
  /** The step's action, hidden once it's done. */
  children: ReactNode;
}) {
  return (
    <li className="flex gap-3">
      <span
        className={cn(
          'flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold',
          done
            ? 'bg-green-700 text-white'
            : 'bg-muted text-foreground',
        )}
      >
        {done ? (
          <>
            <Check className="size-4" aria-hidden />
            <span className="sr-only">Done:</span>
          </>
        ) : (
          number
        )}
      </span>
      <div className="min-w-0 space-y-2">
        <div>
          <p className="text-sm font-medium leading-7">{title}</p>
          <p className="text-sm text-muted-foreground">{detail}</p>
        </div>
        {!done && children}
      </div>
    </li>
  );
}
