import {getServerSession} from 'next-auth/next';
import {redirect} from 'next/navigation';
import {ExercisePage} from '@/components/exercise-page';
import {authOptions} from '@/lib/auth-options';
import {listExerciseGoals} from '@/lib/data/exercise-goals';
import {listExerciseLogs} from '@/lib/data/exercise-logs';
import {getTodaysPlanStatus} from '@/lib/exercise-plan';
import {getTodayRange, getUserTimeZone} from '@/lib/timezone';

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{plan?: string}>;
}) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect('/login');

  const userId = session.user.id;
  const timeZone = await getUserTimeZone();
  const {start, end} = getTodayRange(timeZone);
  const [{plan}, logs, weeklyPlan] = await Promise.all([
    searchParams,
    listExerciseLogs(userId, {loggedAt: {gte: start, lte: end}}),
    listExerciseGoals(userId),
  ]);
  const goals = await getTodaysPlanStatus(userId, timeZone, logs);
  const plannedIds = new Set(goals.map((goal) => goal.id));

  return (
    <ExercisePage
      goals={goals}
      weeklyPlan={weeklyPlan}
      // The dashboard links here with it open, to make a first plan.
      defaultPlanOpen={plan !== undefined}
      extras={logs.filter(
        (log) => !log.exerciseGoalId || !plannedIds.has(log.exerciseGoalId),
      )}
    />
  );
}
