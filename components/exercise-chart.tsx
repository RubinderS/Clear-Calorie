'use client';

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Rectangle,
  type RectangleProps,
  type TooltipProps,
} from 'recharts';
import {EmptyChart} from '@/components/week-card';
import {exerciseColors} from '@/lib/chart-colors';

export interface ExerciseChartDatum {
  date: string;
  done: number;
  /** Planned today and not done yet; it isn't missed until the day is over. */
  left: number;
  missed: number;
  extra: number;
  isToday: boolean;
}

const SERIES = [
  {key: 'done', label: 'Done'},
  {key: 'left', label: 'Left today'},
  {key: 'missed', label: 'Missed'},
  {key: 'extra', label: 'Extra'},
] as const;

type SeriesKey = (typeof SERIES)[number]['key'];

/** The highest non-empty segment of a day's stack, which gets the rounded top. */
function topSegment(datum: ExerciseChartDatum): SeriesKey | undefined {
  return [...SERIES].reverse().find(({key}) => datum[key] > 0)?.key;
}

function segmentShape(key: SeriesKey) {
  function Segment(shapeProps: unknown) {
    const props = shapeProps as RectangleProps & {
      payload?: ExerciseChartDatum;
    };
    const isTop = props.payload && topSegment(props.payload) === key;
    return (
      <Rectangle
        {...props}
        radius={isTop ? [8, 8, 0, 0] : 0}
        // Card-colored stroke leaves a gap between stacked segments.
        {...(key === 'left'
          ? {stroke: exerciseColors.done, strokeWidth: 1.5, strokeDasharray: '4 3'}
          : {stroke: 'hsl(var(--card))', strokeWidth: 2})}
      />
    );
  }
  return Segment;
}

const segmentShapes = {
  done: segmentShape('done'),
  left: segmentShape('left'),
  missed: segmentShape('missed'),
  extra: segmentShape('extra'),
};

function ExerciseTooltip({active, payload}: TooltipProps<number, string>) {
  const datum = payload?.[0]?.payload as ExerciseChartDatum | undefined;
  if (!active || !datum) return null;

  const planned = datum.done + datum.left + datum.missed;
  const lines: string[] = [];
  if (planned > 0) {
    const percent = Math.round((datum.done / planned) * 100);
    lines.push(`${datum.done} of ${planned} planned done (${percent}%)`);
    if (datum.left > 0) lines.push(`${datum.left} left`);
    if (datum.missed > 0) lines.push(`${datum.missed} missed`);
  } else {
    lines.push('Rest day');
  }
  if (datum.extra > 0) lines.push(`${datum.extra} extra`);

  return (
    <div className="rounded-xl border bg-card px-3 py-2 text-sm text-card-foreground shadow-md">
      <p className="font-medium">{datum.isToday ? 'Today' : datum.date}</p>
      {lines.map((line) => (
        <p key={line} className="text-muted-foreground">
          {line}
        </p>
      ))}
    </div>
  );
}

export function ExerciseChart({data}: {data: ExerciseChartDatum[]}) {
  const isEmpty = data.every(
    (datum) => datum.done + datum.left + datum.missed + datum.extra === 0,
  );
  if (isEmpty) {
    return <EmptyChart>No exercise planned or logged this week</EmptyChart>;
  }
  // Only what's in the chart, so a quiet week has nothing to look up.
  const series = SERIES.filter(({key}) => data.some((datum) => datum[key] > 0));

  return (
    <div>
      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{top: 8, right: 8, left: -20, bottom: 0}}>
            <CartesianGrid
              strokeDasharray="4 4"
              stroke="hsl(var(--border))"
              vertical={false}
            />
            <XAxis
              dataKey="date"
              tick={{fill: 'hsl(var(--muted-foreground))', fontSize: 12}}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={{fill: 'hsl(var(--muted-foreground))', fontSize: 12}}
              axisLine={false}
              tickLine={false}
              allowDecimals={false}
            />
            <Tooltip
              cursor={{fill: 'hsl(var(--muted) / 30%)'}}
              content={<ExerciseTooltip />}
            />
            {series.map(({key, label}) => (
              <Bar
                key={key}
                dataKey={key}
                name={label}
                stackId="exercise"
                maxBarSize={56}
                fill={exerciseColors[key]}
                shape={segmentShapes[key]}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ul
        aria-label="Legend"
        className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground"
      >
        {series.map(({key, label}) => (
          <li key={key} className="flex items-center gap-1.5">
            <span
              aria-hidden
              className="size-2.5 rounded-sm"
              style={{
                backgroundColor: exerciseColors[key],
                border: key === 'left' ? `1px dashed ${exerciseColors.done}` : undefined,
              }}
            />
            {label}
          </li>
        ))}
      </ul>
    </div>
  );
}
