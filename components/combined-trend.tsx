'use client';

import {useState} from 'react';
import Link from 'next/link';
import {format, parseISO} from 'date-fns';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  chartMinSpan,
  formatMetricValue,
  TREND_WEEKS,
  type TrackedMetric,
} from '@/lib/body-metrics';
import {trendColors} from '@/lib/chart-colors';
import type {CombinedWeek} from '@/lib/combined-trend';
import {roundNumber} from '@/lib/decimal';
import {ADAPTIVE_MIN_DAYS} from '@/lib/tdee';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {Select} from '@/components/ui/select';
import {AXIS_TICK, CHART_MARGIN, TOOLTIP_STYLE, TrendChart} from '@/components/trend-chart';
import {rangeLabel} from '@/components/food-trend';

/** One hover across the stacked charts, which share their weeks. */
const SYNC_ID = 'combined-trend';
const CALORIES = {unit: 'kcal', decimals: 0};
const WEIGHT = {unit: 'kg', decimals: 1};
/** Weekly changes are small, so they get a decimal more than weight. */
const CHANGE = {unit: 'kg', decimals: 2};
const GRID = {strokeDasharray: '4 4', stroke: 'hsl(var(--border))', vertical: false};
const BAR_CURSOR = {fill: 'hsl(var(--muted) / 0.5)'};

type CombinedTrendProps = {
  /** Newest first. */
  weeks: CombinedWeek[];
  /** Active body metrics, keyed into each week's `metrics`. */
  metrics: TrackedMetric[];
  calorieGoal: number | null;
  /** Null without a profile to estimate it from. */
  maintenance: {calories: number; isEstimate: boolean} | null;
};

const chartDate = (week: CombinedWeek) => format(parseISO(week.end), 'MMM dd');
const rounded = (value: number | null, decimals: number) =>
  value === null ? null : roundNumber(value, decimals);

/**
 * Calories, weight and a body measurement week by week, stacked on one hover,
 * then the weight change each week's calories imply beside the actual change.
 */
export function CombinedTrend({weeks, metrics, calorieGoal, maintenance}: CombinedTrendProps) {
  const [metricId, setMetricId] = useState(metrics[0]?.id ?? '');
  const metric = metrics.find(({id}) => id === metricId) ?? metrics[0];
  // Charts run oldest to newest; empty weeks stay in as gaps.
  const chronological = weeks.slice().reverse();

  if (weeks.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Calories and weight</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Nothing logged in the {TREND_WEEKS} weeks before today. Log food and
            weigh in to see them side by side.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Calories and weight</CardTitle>
          <CardDescription>
            Each point averages the 7 days up to its date, counting only days
            with food logged. Today is left out until it&apos;s over.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <section aria-labelledby="trend-calories" className="space-y-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4">
              <h4 id="trend-calories" className="text-sm font-medium">
                Avg calories per day
              </h4>
              <ReferenceKey calorieGoal={calorieGoal} maintenance={maintenance} />
            </div>
            <CalorieBars
              data={chronological.map((week) => ({
                date: chartDate(week),
                value: rounded(week.calories, CALORIES.decimals),
              }))}
              calorieGoal={calorieGoal}
              maintenance={maintenance?.calories ?? null}
            />
          </section>

          <section aria-labelledby="trend-weight" className="space-y-1">
            <h4 id="trend-weight" className="text-sm font-medium">
              Avg weight <span className="font-normal text-muted-foreground">(kg)</span>
            </h4>
            <TrendChart
              data={chronological.map((week) => ({
                date: chartDate(week),
                value: rounded(week.weight, WEIGHT.decimals),
              }))}
              minSpan={chartMinSpan('kg')}
              unit="kg"
              name="Avg weight"
              color={trendColors.weight}
              syncId={SYNC_ID}
              band
              className="h-44"
            />
          </section>

          {metric && (
            <section aria-labelledby="trend-metric" className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 id="trend-metric" className="text-sm font-medium">
                  Avg {metric.label.toLowerCase()}{' '}
                  <span className="font-normal text-muted-foreground">({metric.unit})</span>
                </h4>
                {metrics.length > 1 && (
                  <Select
                    aria-label="Body measurement"
                    value={metric.id}
                    onChange={(event) => setMetricId(event.target.value)}
                    wrapperClassName="w-44"
                    className="h-9"
                  >
                    {metrics.map(({id, label}) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </Select>
                )}
              </div>
              <TrendChart
                data={chronological.map((week) => ({
                  date: chartDate(week),
                  value: rounded(week.metrics[metric.id] ?? null, metric.decimals),
                }))}
                minSpan={chartMinSpan(metric.unit)}
                unit={metric.unit}
                name={`Avg ${metric.label.toLowerCase()}`}
                syncId={SYNC_ID}
                band
                className="h-44"
              />
            </section>
          )}
        </CardContent>
      </Card>

      <ExpectedVsActual weeks={weeks} maintenance={maintenance} />
    </div>
  );
}

/** Names the calorie chart's lines, since they carry no labels of their own. */
function ReferenceKey({
  calorieGoal,
  maintenance,
}: Pick<CombinedTrendProps, 'calorieGoal' | 'maintenance'>) {
  if (calorieGoal === null && maintenance === null) return null;
  return (
    <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground tabular-nums">
      {calorieGoal !== null && (
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="w-4 border-t-2 border-foreground/60" />
          Goal {formatMetricValue(calorieGoal, CALORIES)}
        </span>
      )}
      {maintenance !== null && (
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="w-4 border-t-2 border-dashed border-foreground/60" />
          Maintenance {formatMetricValue(maintenance.calories, CALORIES)}
        </span>
      )}
    </p>
  );
}

/** Evenly spaced ticks from zero, with room above the bars and both lines. */
function calorieTicks(values: number[]): number[] {
  const top = Math.max(0, ...values) * 1.1;
  const step = top > 2500 ? 1000 : 500;
  const count = Math.max(1, Math.ceil(top / step));
  return Array.from({length: count + 1}, (_, i) => i * step);
}

function CalorieBars({
  data,
  calorieGoal,
  maintenance,
}: {
  data: {date: string; value: number | null}[];
  calorieGoal: number | null;
  maintenance: number | null;
}) {
  const references = [calorieGoal, maintenance].filter((value) => value !== null);
  const ticks = calorieTicks([
    ...data.flatMap(({value}) => (value === null ? [] : [value])),
    ...references,
  ]);
  return (
    <div className="h-44 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} syncId={SYNC_ID} margin={CHART_MARGIN}>
          <CartesianGrid {...GRID} />
          <XAxis dataKey="date" tick={AXIS_TICK} axisLine={false} tickLine={false} />
          <YAxis
            domain={[0, ticks[ticks.length - 1]]}
            ticks={ticks}
            allowDecimals={false}
            tick={AXIS_TICK}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip cursor={BAR_CURSOR} contentStyle={TOOLTIP_STYLE} />
          <Bar
            dataKey="value"
            name="Avg calories"
            unit=" kcal"
            fill={trendColors.food}
            maxBarSize={24}
            radius={[4, 4, 0, 0]}
          />
          {calorieGoal !== null && (
            <ReferenceLine
              y={calorieGoal}
              stroke="hsl(var(--foreground) / 0.6)"
              strokeWidth={1.5}
              ifOverflow="extendDomain"
            />
          )}
          {maintenance !== null && (
            <ReferenceLine
              y={maintenance}
              stroke="hsl(var(--foreground) / 0.6)"
              strokeWidth={1.5}
              strokeDasharray="5 4"
              ifOverflow="extendDomain"
            />
          )}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * Ticks around zero in tidy steps, half a kilo unless the changes are big,
 * always at least one step either side.
 */
function changeTicks(values: number[]): number[] {
  const step = Math.max(...values.map(Math.abs), 0) > 2 ? 1 : 0.5;
  const low = Math.floor(Math.min(-step, ...values) / step);
  const high = Math.ceil(Math.max(step, ...values) / step);
  return Array.from({length: high - low + 1}, (_, i) => (low + i) * step);
}

function ExpectedVsActual({
  weeks,
  maintenance,
}: Pick<CombinedTrendProps, 'weeks' | 'maintenance'>) {
  const chronological = weeks.slice().reverse();
  const data = chronological.map((week) => ({
    date: chartDate(week),
    expected: rounded(week.expectedChange, CHANGE.decimals),
    actual: rounded(week.weightChange, CHANGE.decimals),
  }));
  const values = data.flatMap(({expected, actual}) =>
    [expected, actual].filter((value) => value !== null),
  );
  const ticks = changeTicks(values);
  const hasActual = weeks.some((week) => week.weightChange !== null);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Expected vs actual change</CardTitle>
        <CardDescription>
          {maintenance === null ? (
            'How much weight each week’s calories should move, beside how much it did.'
          ) : (
            <>
              Expected is what each week&apos;s calories imply at{' '}
              {formatMetricValue(maintenance.calories, CALORIES)} a day maintenance,
              about 7,700 kcal per kg. Actual is the change in average weight from
              the week before, so water and timing make single weeks noisy.
            </>
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {maintenance === null ? (
          <p className="text-sm text-muted-foreground">
            <Link href="/profile" className="font-medium text-primary hover:underline">
              Fill in your profile
            </Link>{' '}
            to estimate your maintenance calories and see what your intake implies.
          </p>
        ) : (
          <>
            <p className="text-xs text-muted-foreground">
              {maintenance.isEstimate
                ? `Maintenance is a formula estimate until you've logged food and weight on ${ADAPTIVE_MIN_DAYS} days.`
                : 'Maintenance is adapted from your food and weigh-ins over the last 4 weeks.'}
            </p>
            <ul
              className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground"
              aria-label="Legend"
            >
              <LegendItem color={trendColors.food} label="Expected, from calories" />
              <LegendItem color={trendColors.weight} label="Actual, from weigh-ins" />
            </ul>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data}
                  barGap={2}
                  margin={CHART_MARGIN}
                >
                  <CartesianGrid {...GRID} />
                  <XAxis dataKey="date" tick={AXIS_TICK} axisLine={false} tickLine={false} />
                  <YAxis
                    domain={[ticks[0], ticks[ticks.length - 1]]}
                    ticks={ticks}
                    tick={AXIS_TICK}
                    tickFormatter={(value: number) => value.toFixed(1)}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip cursor={BAR_CURSOR} contentStyle={TOOLTIP_STYLE} />
                  <ReferenceLine y={0} stroke="hsl(var(--muted-foreground))" />
                  <Bar
                    dataKey="expected"
                    name="Expected"
                    unit=" kg"
                    fill={trendColors.food}
                    maxBarSize={12}
                    radius={[3, 3, 0, 0]}
                  />
                  <Bar
                    dataKey="actual"
                    name="Actual"
                    unit=" kg"
                    fill={trendColors.weight}
                    maxBarSize={12}
                    radius={[3, 3, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
            {!hasActual && (
              <p className="text-sm text-muted-foreground">
                Weigh in during two weeks in a row to see the actual change.
              </p>
            )}
          </>
        )}
        <WeekTable weeks={weeks} showExpected={maintenance !== null} />
      </CardContent>
    </Card>
  );
}

function LegendItem({color, label}: {color: string; label: string}) {
  return (
    <li className="flex items-center gap-1.5 whitespace-nowrap">
      <span aria-hidden className="size-2.5 rounded-sm" style={{backgroundColor: color}} />
      {label}
    </li>
  );
}

const DASH = <span className="text-muted-foreground/60">–</span>;

/** A column header with its unit beneath, so the cells stay short on phones. */
function ColumnHead({label, unit, last}: {label: string; unit: string; last?: boolean}) {
  return (
    <th scope="col" className={`py-2 font-medium ${last ? 'pl-1 sm:pl-2' : 'px-1 sm:px-2'}`}>
      {label}
      <span className="block font-normal text-muted-foreground/70">{unit}</span>
    </th>
  );
}

/** Every week's numbers, for reading exact values and without the charts. */
function WeekTable({weeks, showExpected}: {weeks: CombinedWeek[]; showExpected: boolean}) {
  const value = (number: number | null, decimals: number) =>
    number === null ? DASH : roundNumber(number, decimals);
  const change = (number: number | null) => {
    if (number === null) return DASH;
    const rounded = roundNumber(number, CHANGE.decimals);
    return `${rounded > 0 ? '+' : ''}${rounded}`;
  };
  return (
    <details className="group text-sm">
      <summary className="cursor-pointer select-none font-medium text-muted-foreground hover:text-foreground">
        Week by week
      </summary>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-right tabular-nums max-sm:text-xs">
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b border-border align-bottom">
              <th scope="col" className="py-2 pr-2 text-left font-medium">Week</th>
              <ColumnHead label="Calories" unit="kcal/day" />
              <ColumnHead label="Weight" unit="kg" />
              <ColumnHead label="Actual" unit="kg" last={!showExpected} />
              {showExpected && <ColumnHead label="Expected" unit="kg" last />}
            </tr>
          </thead>
          <tbody>
            {weeks.map((week) => (
              <tr key={week.start} className="border-b border-border/50 last:border-0">
                <th scope="row" className="py-2 pr-2 text-left font-normal text-muted-foreground sm:whitespace-nowrap">
                  {rangeLabel(week.start, week.end)}
                </th>
                <td className="whitespace-nowrap px-1 py-2 sm:px-2">
                  {value(week.calories, CALORIES.decimals)}
                </td>
                <td className="whitespace-nowrap px-1 py-2 sm:px-2">
                  {value(week.weight, WEIGHT.decimals)}
                </td>
                <td className={`whitespace-nowrap py-2 ${showExpected ? 'px-1 sm:px-2' : 'pl-1 sm:pl-2'}`}>
                  {change(week.weightChange)}
                </td>
                {showExpected && (
                  <td className="whitespace-nowrap py-2 pl-1 sm:pl-2">{change(week.expectedChange)}</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
