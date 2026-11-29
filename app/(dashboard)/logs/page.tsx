import {getServerSession} from 'next-auth/next';
import {redirect} from 'next/navigation';
import {format, parseISO, subDays} from 'date-fns';
import {authOptions} from '@/lib/auth-options';
import {isAiEnabled} from '@/lib/ai';
import {getTodaysPlanStatus} from '@/lib/exercise-plan';
import {countLogsByMetric, listBodyMetricsWithLogs} from '@/lib/data/body-metrics';
import {listExerciseLogs} from '@/lib/data/exercise-logs';
import {listFoodLogs} from '@/lib/data/food-logs';
import {findGoals} from '@/lib/data/goals';
import {listWeightLogs} from '@/lib/data/weight-logs';
import {loadProfileSummary} from '@/lib/profile';
import {combinedWeeks} from '@/lib/combined-trend';
import {CombinedTrend} from '@/components/combined-trend';
import {getTodayRange, getUserTimeZone, toZoned} from '@/lib/timezone';
import {TogglerNav} from '@/components/ui/toggler';
import {FoodLog} from '@/components/food-log';
import {ExerciseLog} from '@/components/exercise-log';
import {WeightLog} from '@/components/weight-log';
import {BodyMetricLog} from '@/components/body-metric-log';
import {BodyMetricsManager} from '@/components/body-metrics-manager';
import {
  ROLLING_AVERAGE_DAYS,
  TREND_WEEKS,
  dailyRollingAverages,
  toTrackedMetric,
} from '@/lib/body-metrics';
import {foodWeeklyAverages} from '@/lib/food-trend';

const toPoint = ({value, loggedAt}: {value: number; loggedAt: Date}) => ({value, loggedAt});

const TABS = [
  {id: 'food', label: 'Food'},
  {id: 'exercise', label: 'Exercise'},
  {id: 'body', label: 'Body'},
  {id: 'trends', label: 'Trends'},
] as const;

type Tab = (typeof TABS)[number]['id'];

function isTab(value: unknown): value is Tab {
  return TABS.some((tab) => tab.id === value);
}

function tabHref(tab: Tab) {
  return `/logs?tab=${tab}`;
}

export default async function LogsPage({
  searchParams,
}: {
  searchParams: Promise<{[key: string]: string | string[] | undefined}>;
}) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect('/login');

  const userId = session.user.id;
  const {tab: tabParam, manage} = await searchParams;
  // The Body tab was called Weight before it held other measurements.
  if (tabParam === 'weight') redirect('/logs?tab=body');
  const tab: Tab = isTab(tabParam) ? tabParam : 'food';
  const timeZone = await getUserTimeZone();
  const content = await renderTab(tab, userId, timeZone, manage === '1');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="hidden text-3xl font-bold md:block">Logs</h1>
        <p className="text-muted-foreground">
          Your logged meals, workouts, weight and body measurements.
        </p>
      </div>

      <TogglerNav
        label="Log type"
        items={TABS.map((item) => ({
          href: tabHref(item.id),
          label: item.label,
        }))}
        current={tabHref(tab)}
        className="w-full sm:inline-grid sm:w-auto"
      />

      {content}
    </div>
  );
}

async function renderTab(
  tab: Tab,
  userId: string,
  timeZone: string,
  /** Open the body measurements dialog. */
  manage: boolean,
) {
  if (tab === 'body') {
    // Today is fixed once, so the fetched range and the cards' weeks agree
    // even if midnight passes while the page renders.
    const todayStart = getTodayRange(timeZone).start;
    // Every entry in the weekly trend's range, beside the latest 30 listed.
    const trendRange = {
      gte: subDays(todayStart, TREND_WEEKS * ROLLING_AVERAGE_DAYS - 1),
    };
    const [entries, withLogs, weightHistory] = await Promise.all([
      listWeightLogs(userId, {take: 30}),
      listBodyMetricsWithLogs(userId, {takeEach: 30, history: trendRange}),
      listWeightLogs(userId, {loggedAt: trendRange}),
    ]);
    const metrics = withLogs.map(({logs, history, ...metric}) => ({
      ...toTrackedMetric(metric),
      archivedAt: metric.archivedAt,
      logs: logs.map(({id, value, loggedAt}) => ({id, value, loggedAt})),
      history: history.map(toPoint),
    }));
    const active = metrics.filter((metric) => !metric.archivedAt);
    const archivedMetrics = metrics.filter((metric) => metric.archivedAt);
    const logCounts = await countLogsByMetric(
      archivedMetrics.map((metric) => metric.id),
    );
    const archived = archivedMetrics.map((metric) => ({
      ...metric,
      logCount: logCounts.get(metric.id) ?? 0,
    }));
    return (
      <div className="space-y-4">
        <div className="flex justify-end">
          {/* Keyed so the body log dialog's manage link, which lands on
              this same page, still opens it. */}
          <BodyMetricsManager
            key={manage ? 'manage' : 'closed'}
            active={active.map(toTrackedMetric)}
            archived={archived.map((metric) => ({
              ...toTrackedMetric(metric),
              logCount: metric.logCount,
            }))}
            defaultOpen={manage}
          />
        </div>
        {/* Weight on its own takes the full width. */}
        <div
          className={`grid gap-6 ${active.length > 0 ? 'lg:grid-cols-2' : ''}`}
        >
          <WeightLog
            entries={entries}
            history={weightHistory.map(({weight, loggedAt}) => ({value: weight, loggedAt}))}
            timeZone={timeZone}
            todayStart={todayStart}
            bodyMetrics={active.map(toTrackedMetric)}
          />
          <BodyMetricLog metrics={active} timeZone={timeZone} todayStart={todayStart} />
        </div>
      </div>
    );
  }

  const {start: todayStart, end: todayEnd} = getTodayRange(timeZone);
  const loggedAt = {gte: todayStart, lte: todayEnd};
  const today = format(toZoned(new Date(), timeZone), 'yyyy-MM-dd');
  const toDay = (date: Date) => format(toZoned(date, timeZone), 'yyyy-MM-dd');

  if (tab === 'trends') {
    // The trend's weeks before today, for food and weigh-ins alike, so each
    // week's intake and weight cover the same days. A day extra, since days
    // are bucketed by local date and a DST change can move the oldest day's
    // midnight by an hour.
    const range = {
      gte: subDays(todayStart, TREND_WEEKS * ROLLING_AVERAGE_DAYS + 1),
      lt: todayStart,
    };
    const yesterday = format(subDays(parseISO(today), 1), 'yyyy-MM-dd');
    const [food, weights, withLogs, goals, profile] = await Promise.all([
      listFoodLogs(userId, {loggedAt: range}),
      listWeightLogs(userId, {loggedAt: range}),
      listBodyMetricsWithLogs(userId, {activeOnly: true, takeEach: 1, history: range}),
      findGoals(userId),
      // Yesterday, as today's food is still being logged.
      loadProfileSummary(userId, timeZone, yesterday),
    ]);
    const maintenance = profile && {
      calories: profile.maintenance.maintenance,
      isEstimate: profile.maintenance.isEstimate,
    };
    const weeks = combinedWeeks({
      calories: food.map(({calories, loggedAt}) => ({value: calories, date: toDay(loggedAt)})),
      weights: weights.map(({weight, loggedAt}) => ({value: weight, date: toDay(loggedAt)})),
      metrics: Object.fromEntries(
        withLogs.map(({id, history}) => [
          id,
          history.map(({value, loggedAt}) => ({value, date: toDay(loggedAt)})),
        ]),
      ),
      today,
      maintenance: maintenance?.calories ?? null,
    });
    return (
      <CombinedTrend
        weeks={weeks}
        // Only metrics with something in the trend's range get a chart.
        metrics={withLogs
          .filter(({history}) => history.length > 0)
          .map(toTrackedMetric)}
        calorieGoal={goals?.calorieGoal ?? null}
        maintenance={maintenance}
      />
    );
  }

  if (tab === 'exercise') {
    const [entries, [first]] = await Promise.all([
      listExerciseLogs(userId, {loggedAt}),
      listExerciseLogs(userId, {order: 'asc', take: 1}),
    ]);
    const plannedExercises = await getTodaysPlanStatus(
      userId,
      timeZone,
      entries,
    );
    return (
      <ExerciseLog
        entries={entries}
        timeZone={timeZone}
        today={today}
        firstDate={first && toDay(first.loggedAt)}
        plannedExercises={plannedExercises}
      />
    );
  }

  const [entries, recent, [first]] = await Promise.all([
    listFoodLogs(userId, {loggedAt}),
    // The weekly trend's weeks before today, which also give the 7-day
    // average and its change. A day extra, since days are bucketed by local
    // date and a DST change can move the oldest day's midnight by an hour.
    listFoodLogs(userId, {
      loggedAt: {
        gte: subDays(todayStart, TREND_WEEKS * ROLLING_AVERAGE_DAYS + 1),
        lt: todayStart,
      },
    }),
    listFoodLogs(userId, {order: 'asc', take: 1}),
  ]);
  const calorieAverage = dailyRollingAverages(
    recent.map((entry) => ({
      value: entry.calories,
      date: toDay(entry.loggedAt),
    })),
    today,
  );
  const weeks = foodWeeklyAverages(
    recent.map(({calories, protein, carbs, fat, saturatedFat, loggedAt}) => ({
      calories,
      protein,
      carbs,
      fat,
      saturatedFat,
      date: toDay(loggedAt),
    })),
    today,
  );
  return (
    <FoodLog
      entries={entries}
      calorieAverage={calorieAverage}
      weeks={weeks}
      timeZone={timeZone}
      today={today}
      firstDate={first && toDay(first.loggedAt)}
      aiEnabled={isAiEnabled()}
    />
  );
}
