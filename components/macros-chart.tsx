'use client';

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  ReferenceLine,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import {ticksUpTo} from '@/lib/chart-axis';

interface MacrosChartProps {
  data: {date: string; value: number; isToday: boolean}[];
  /** Shown in the tooltip, e.g. "Calories" and "kcal". */
  name: string;
  unit: string;
  goal: number;
  color?: string;
}

/** A nutrient's daily totals against its goal, with today, still being logged, faded. */
export function MacrosChart({
  data,
  name,
  unit,
  goal,
  color = 'hsl(var(--primary))',
}: MacrosChartProps) {
  // Up to the goal too, or a week of small days would leave it off the chart.
  const ticks = ticksUpTo(Math.max(goal, ...data.map(({value}) => value)));

  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        {/* The right margin holds the goal line's label. */}
        <BarChart data={data} margin={{top: 8, right: 40, left: -20, bottom: 0}}>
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
            domain={[0, ticks[ticks.length - 1]]}
            ticks={ticks}
            tick={{fill: 'hsl(var(--muted-foreground))', fontSize: 12}}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{fill: 'hsl(var(--muted) / 30%)'}}
            contentStyle={{
              backgroundColor: 'hsl(var(--card))',
              borderColor: 'hsl(var(--border))',
              borderRadius: '0.75rem',
              color: 'hsl(var(--foreground))',
              boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)',
            }}
            itemStyle={{color: 'hsl(var(--foreground))'}}
          />
          <Bar
            dataKey="value"
            name={name}
            unit={` ${unit}`}
            fill={color}
            radius={[8, 8, 0, 0]}
            maxBarSize={56}
          >
            {data.map(({date, isToday}) => (
              <Cell key={date} fill={color} fillOpacity={isToday ? 0.45 : 1} />
            ))}
          </Bar>
          <ReferenceLine
            y={goal}
            stroke="hsl(var(--foreground))"
            strokeWidth={1.5}
            strokeDasharray="6 4"
            label={{
              value: 'Goal',
              position: 'right',
              fill: 'hsl(var(--foreground))',
              fontSize: 12,
              fontWeight: 500,
            }}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
