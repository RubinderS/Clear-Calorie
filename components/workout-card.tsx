import Link from 'next/link';
import {Button} from '@/components/ui/button';
import {Card, CardContent, CardHeader, CardTitle} from '@/components/ui/card';
import {Progress} from '@/components/ui/progress';

interface PlanProgress {
  done: number;
  total: number;
}

interface WorkoutCardProps extends PlanProgress {
  /** What today's plan works, e.g. "Chest day"; null when it can't tell. */
  focus: string | null;
  /** Whether anything is planned on any day. */
  hasPlan: boolean;
}

/** What today's workout is, how far along it is, and the way into it. */
export function WorkoutCard({done, total, focus, hasPlan}: WorkoutCardProps) {
  const {title, detail, action, href} = workoutState({done, total, focus, hasPlan});

  return (
    <Card className="flex flex-col">
      <CardHeader>
        <CardTitle>Today&apos;s workout</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-6">
        <div className="flex flex-1 flex-col justify-center gap-3">
          <div>
            <p className="text-2xl font-bold tracking-tight">{title}</p>
            <p className="text-sm text-muted-foreground">{detail}</p>
          </div>
          {total > 0 && <PlanBar done={done} total={total} />}
        </div>
        <Button asChild variant="outline" className="h-11 w-full">
          <Link href={href}>{action}</Link>
        </Button>
      </CardContent>
    </Card>
  );
}

function workoutState({done, total, focus, hasPlan}: WorkoutCardProps) {
  if (total === 0) {
    return hasPlan
      ? {
          title: 'Rest day',
          detail: 'Nothing planned for today.',
          action: 'Open exercise',
          href: '/exercise',
        }
      : {
          title: 'No plan yet',
          detail: 'Pick exercises for each day of the week.',
          action: 'Plan workouts',
          href: '/exercise?plan',
        };
  }
  return {
    title: focus ?? "Today's plan",
    detail: `${done} of ${total} ${total === 1 ? 'exercise' : 'exercises'} done`,
    action:
      done === 0
        ? 'Start workout'
        : done < total
          ? 'Continue workout'
          : 'View workout',
    href: '/exercise',
  };
}

/** How much of a day's exercise plan is done. */
export function PlanBar({done, total}: PlanProgress) {
  return (
    <div
      role="progressbar"
      aria-label="Exercise plan completed"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
    >
      <Progress
        value={(done / total) * 100}
        indicatorClassName="bg-green-500"
      />
    </div>
  );
}
