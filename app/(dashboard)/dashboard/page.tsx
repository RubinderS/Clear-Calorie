import {getServerSession} from 'next-auth/next';
import {redirect} from 'next/navigation';
import Link from 'next/link';
import {FileText} from 'lucide-react';
import {differenceInCalendarDays, format, parseISO, subDays} from 'date-fns';
import {authOptions} from '@/lib/auth-options';
import {listBodyMetrics} from '@/lib/data/body-metrics';
import {listExerciseGoals} from '@/lib/data/exercise-goals';
import {listExerciseLogs} from '@/lib/data/exercise-logs';
import {listFoodLogs} from '@/lib/data/food-logs';
import {findGoals} from '@/lib/data/goals';
import {listWeightLogs} from '@/lib/data/weight-logs';
import {findLatestUnseenReportWeek} from '@/lib/data/weekly-reports';
import {
  getTodayDate,
  getTodayRange,
  getUserTimeZone,
  toZoned,
} from '@/lib/timezone';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {MacrosChart} from '@/components/macros-chart';
import {macroColors} from '@/lib/chart-colors';
import {WeightChart} from '@/components/weight-chart';
import {RollingAverage} from '@/components/rolling-average';
import {
  ExerciseChart,
  type ExerciseChartDatum,
} from '@/components/exercise-chart';
import {GettingStarted} from '@/components/getting-started';
import {NutritionProgress} from '@/components/nutrition-progress';
import {QuickLog} from '@/components/quick-log';
import {EmptyChart, WeekCard, type WeekView} from '@/components/week-card';
import {WorkoutCard} from '@/components/workout-card';
import {Button} from '@/components/ui/button';
import {formatWeekRange} from '@/components/weekly-report';
import {Decimal, sumNumbers} from '@/lib/decimal';
import {getPlannedCounts, getTodaysPlanStatus} from '@/lib/exercise-plan';
import {dayFocus} from '@/lib/day-focus';
import {goalCatalogIds, planProgress} from '@/lib/exercise';
import {isAiEnabled} from '@/lib/ai';
import {exerciseTakeaway, formatDaysAgo, goalTakeaway} from '@/lib/week-summary';
import {
  ROLLING_AVERAGE_DAYS,
  dailyRollingAverages,
  rollingAverages,
  toTrackedMetric,
} from '@/lib/body-metrics';

// One or two logged days don't make a weekly average.
const MIN_AVERAGE_DAYS = 3;

export default async function DashboardPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect('/login');

  const userId = session.user.id;
  const timeZone = await getUserTimeZone();
  const {start: todayStart, end: todayEnd} = getTodayRange(timeZone);
  const today = getTodayDate(timeZone);
  const weekDates = Array.from({length: 7}, (_, i) =>
    format(subDays(todayStart, 6 - i), 'yyyy-MM-dd'),
  );

  const [
    goals,
    todaysFood,
    todaysExercise,
    recentWeights,
    averageWeights,
    weekFood,
    weekExercise,
    weekPlannedCounts,
    unseenReport,
    bodyMetrics,
    latestFood,
    weeklyPlan,
  ] = await Promise.all([
    findGoals(userId),
    listFoodLogs(userId, {loggedAt: {gte: todayStart, lte: todayEnd}}),
    listExerciseLogs(userId, {loggedAt: {gte: todayStart, lte: todayEnd}}),
    listWeightLogs(userId, {take: 7}),
    // Two weeks for the 7-day average and its change.
    listWeightLogs(userId, {
      loggedAt: {gte: subDays(todayStart, 2 * ROLLING_AVERAGE_DAYS - 1)},
    }),
    // Two weeks before today for the 7-day average and its change.
    listFoodLogs(userId, {
      loggedAt: {gte: subDays(todayStart, 2 * ROLLING_AVERAGE_DAYS), lte: todayEnd},
      order: 'asc',
    }),
    listExerciseLogs(userId, {
      loggedAt: {gte: subDays(todayStart, 6), lte: todayEnd},
      order: 'asc',
    }),
    getPlannedCounts(userId, weekDates, timeZone),
    findLatestUnseenReportWeek(userId),
    listBodyMetrics(userId, {activeOnly: true}).then((metrics) =>
      metrics.map(toTrackedMetric),
    ),
    listFoodLogs(userId, {take: 1}),
    listExerciseGoals(userId),
  ]);
  const isNewUser = latestFood.length === 0;
  const hasPlan = weeklyPlan.length > 0;
  const aiEnabled = isAiEnabled();

  const todaysExerciseGoals = await getTodaysPlanStatus(
    userId,
    timeZone,
    todaysExercise,
  );

  const caloriesIn = sumNumbers(todaysFood.map((item) => item.calories));
  const protein = sumNumbers(todaysFood.map((item) => item.protein));
  const carbs = sumNumbers(todaysFood.map((item) => item.carbs));
  const fat = sumNumbers(todaysFood.map((item) => item.fat));
  const saturatedFat = sumNumbers(todaysFood.map((item) => item.saturatedFat));

  const calorieGoal = goals?.calorieGoal ?? 2000;
  const proteinGoal = goals?.proteinGoal ?? 150;
  const carbsGoal = goals?.carbsGoal ?? 250;
  const fatGoal = goals?.fatGoal ?? 70;
  const saturatedFatGoal = goals?.saturatedFatGoal ?? 20;

  const macroItems = [
    {
      label: 'Protein',
      value: protein,
      goal: proteinGoal,
      unit: 'g',
      colorClassName: 'text-purple-500',
      isTarget: true,
    },
    {
      label: 'Carbs',
      value: carbs,
      goal: carbsGoal,
      unit: 'g',
      colorClassName: 'text-blue-500',
    },
    {
      label: 'Fat',
      value: fat,
      goal: fatGoal,
      unit: 'g',
      colorClassName: 'text-amber-500',
      part: {
        label: 'Saturated fat',
        value: saturatedFat,
        goal: saturatedFatGoal,
        unit: 'g',
        colorClassName: 'text-orange-700',
      },
    },
  ];

  const weekMap = new Map<string, {calories: Decimal; protein: Decimal}>();
  for (const date of weekDates) {
    weekMap.set(date, {calories: new Decimal(0), protein: new Decimal(0)});
  }
  const foodDays = weekFood.map((item) => ({
    ...item,
    date: format(toZoned(item.loggedAt, timeZone), 'yyyy-MM-dd'),
  }));
  for (const item of foodDays) {
    const totals = weekMap.get(item.date);
    // Older days are only for the average.
    if (!totals) continue;
    totals.calories = totals.calories.plus(item.calories);
    totals.protein = totals.protein.plus(item.protein);
  }
  const calorieAverage = dailyRollingAverages(
    foodDays.map(({calories, date}) => ({value: calories, date})),
    today,
    MIN_AVERAGE_DAYS,
  );
  // parseISO keeps date-only keys at local midnight; new Date() would read them as UTC.
  const chartDay = (date: string) => ({
    date: format(parseISO(date), 'MMM dd'),
    isToday: date === today,
  });
  const dailyTotals = (key: 'calories' | 'protein') =>
    weekDates.map((date) => ({...chartDay(date), value: weekMap.get(date)![key].toNumber()}));
  const loggedDates = weekDates.filter((date) => foodDays.some((item) => item.date === date));
  const loggedTotals = (key: 'calories' | 'protein') =>
    loggedDates.map((date) => ({date, value: weekMap.get(date)![key].toNumber()}));

  // Ticked planned exercises keep goalDate even if the goal is later deleted.
  const exerciseCounts = new Map(
    weekDates.map((date) => [date, {done: 0, extra: 0}]),
  );
  for (const item of weekExercise) {
    const date = format(toZoned(item.loggedAt, timeZone), 'yyyy-MM-dd');
    const counts = exerciseCounts.get(date);
    if (!counts) continue;
    if (item.goalDate) counts.done++;
    else counts.extra++;
  }
  const exerciseData: ExerciseChartDatum[] = weekDates.map((date) => {
    const counts = exerciseCounts.get(date)!;
    const planned = weekPlannedCounts.get(date) ?? 0;
    // Optional exercises stand in for missed ones; beyond the plan they're extras.
    const done = Math.min(counts.done, planned);
    const extra = counts.extra + counts.done - done;
    const undone = planned - done;
    const isToday = date === today;
    return {
      ...chartDay(date),
      done,
      left: isToday ? undone : 0,
      missed: isToday ? 0 : undone,
      extra,
    };
  });

  const weightAverage = rollingAverages(
    averageWeights.map(({weight, loggedAt}) => ({value: weight, loggedAt})),
    todayStart,
  );

  const weightData = recentWeights
    .slice()
    .reverse()
    .map((entry) => ({
      date: format(toZoned(entry.loggedAt, timeZone), 'MMM dd'),
      weight: entry.weight,
    }));
  const latestWeight = recentWeights.at(0);
  const daysSinceWeighed =
    latestWeight &&
    differenceInCalendarDays(
      parseISO(today),
      parseISO(format(toZoned(latestWeight.loggedAt, timeZone), 'yyyy-MM-dd')),
    );

  const weekViews: WeekView[] = [
    {
      value: 'calories',
      label: 'Calories',
      takeaway: goalTakeaway(loggedTotals('calories'), {
        today,
        goal: calorieGoal,
        unit: 'kcal',
        kind: 'limit',
      }),
      detail: calorieAverage.avg !== null && (
        <RollingAverage
          avg={calorieAverage.avg}
          prevAvg={calorieAverage.prevAvg}
          unit="kcal"
          decimals={0}
        />
      ),
      chart:
        loggedDates.length === 0 ? (
          <EmptyChart>No food logged this week</EmptyChart>
        ) : (
          <MacrosChart
            data={dailyTotals('calories')}
            name="Calories"
            unit="kcal"
            goal={calorieGoal}
          />
        ),
    },
    {
      value: 'protein',
      label: 'Protein',
      takeaway: goalTakeaway(loggedTotals('protein'), {
        today,
        goal: proteinGoal,
        unit: 'g',
        kind: 'target',
      }),
      chart:
        loggedDates.length === 0 ? (
          <EmptyChart>No food logged this week</EmptyChart>
        ) : (
          <MacrosChart
            data={dailyTotals('protein')}
            name="Protein"
            unit="g"
            goal={proteinGoal}
            color={macroColors.Protein}
          />
        ),
    },
    {
      value: 'exercise',
      label: 'Exercise',
      takeaway: exerciseTakeaway(exerciseData),
      chart: <ExerciseChart data={exerciseData} />,
    },
    {
      value: 'weight',
      label: 'Weight',
      takeaway:
        latestWeight === undefined || daysSinceWeighed === undefined
          ? 'Not weighed yet'
          : `Last weighed ${formatDaysAgo(daysSinceWeighed)}: ${latestWeight.weight} kg`,
      detail: weightAverage.avg !== null && (
        <RollingAverage
          avg={weightAverage.avg}
          prevAvg={weightAverage.prevAvg}
          unit="kg"
          decimals={1}
        />
      ),
      chart:
        weightData.length === 0 ? (
          <EmptyChart>Log your weight to see it here</EmptyChart>
        ) : (
          <WeightChart data={weightData} />
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="hidden text-3xl font-bold md:block">Dashboard</h1>
          <p className="text-muted-foreground">
            {format(parseISO(today), 'EEEE, d MMMM')}
          </p>
        </div>
        <QuickLog aiEnabled={aiEnabled} bodyMetrics={bodyMetrics} />
      </div>

      {unseenReport && (
        <Card role="region" aria-label="New weekly report">
          <CardContent className="flex flex-wrap items-center gap-3 pt-6">
            <FileText className="h-5 w-5 shrink-0 text-primary" aria-hidden />
            <p className="min-w-0 flex-1 text-sm">
              Your weekly report for{' '}
              {formatWeekRange(unseenReport.weekStart, unseenReport.weekEnd)}{' '}
              is ready.
            </p>
            <Button asChild size="sm">
              <Link href="/reports">View report</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {isNewUser && (
        <GettingStarted
          hasGoals={goals !== null}
          hasPlan={hasPlan}
          calorieGoal={calorieGoal}
          aiEnabled={aiEnabled}
        />
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Today&apos;s progress</CardTitle>
          </CardHeader>
          <CardContent>
            <NutritionProgress
              calories={{eaten: caloriesIn, goal: calorieGoal}}
              macros={macroItems}
              // New users get this as their first step instead.
              calorieNote={
                goals === null && !isNewUser ? (
                  <p className="text-xs text-muted-foreground">
                    Default goal ·{' '}
                    <Link
                      href="/profile"
                      className="font-medium text-foreground underline underline-offset-4"
                    >
                      Set yours
                    </Link>
                  </p>
                ) : undefined
              }
            />
          </CardContent>
        </Card>
        <WorkoutCard
          {...planProgress(todaysExerciseGoals, (goal) => goal.completed)}
          focus={dayFocus(
            todaysExerciseGoals.filter((goal) => !goal.isOptional).map(goalCatalogIds),
          )}
          hasPlan={hasPlan}
        />
      </div>

      <WeekCard views={weekViews} />
    </div>
  );
}
