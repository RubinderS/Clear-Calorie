'use client';

import {useId} from 'react';
import {
  Bar,
  ComposedChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';

/** A null value leaves a gap in the line. */
type TrendPoint = {date: string; value: number | null};

interface TrendChartProps {
  data: TrendPoint[];
  /**
   * Minimum visible range on the Y axis so small day-to-day fluctuations
   * don't get stretched into dramatic swings.
   */
  minSpan: number;
  /** Shown in the tooltip, e.g. "cm". */
  unit?: string;
  /** Tooltip name for the value. */
  name?: string;
  /** Line and fill colour; the theme's primary by default. */
  color?: string;
  /** Charts sharing one hover; their data needs the same points in order. */
  syncId?: string;
  /**
   * Centres each point in an equal slot, as a bar chart places its bars, so
   * the points line up with a bar chart stacked above or below.
   */
  band?: boolean;
  className?: string;
}

/** The trend charts' tooltip box. */
export const TOOLTIP_STYLE = {
  backgroundColor: 'hsl(var(--card))',
  borderColor: 'hsl(var(--border))',
  borderRadius: '0.75rem',
  color: 'hsl(var(--foreground))',
  boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)',
};

export const AXIS_TICK = {fill: 'hsl(var(--muted-foreground))', fontSize: 12};

/** Stacked charts need the same margin for their plots to line up. */
export const CHART_MARGIN = {top: 8, right: 8, left: -20, bottom: 0};

function getYDomain(data: TrendPoint[], minSpan: number): [number, number] {
  const values = data
    .map((d) => d.value)
    .filter((value): value is number => value !== null && Number.isFinite(value));
  if (values.length === 0) return [0, minSpan];

  const min = Math.min(...values);
  const max = Math.max(...values);
  const mid = (min + max) / 2;
  // Keep the data within the middle two-thirds, never zoom tighter than
  // minSpan, and scale the floor with magnitude so metrics with large values
  // (or custom units falling back to a tiny minSpan) don't exaggerate noise.
  const padding = (max - min) * 0.25;
  const span = Math.max(
    max - min + padding * 2,
    minSpan,
    Math.abs(mid) * 0.1,
  );

  const lower = Math.max(0, Math.floor(mid - span / 2));
  const upper = Math.ceil(lower + span);
  return [lower, upper];
}

export function TrendChart({
  data,
  minSpan,
  unit,
  name = 'value',
  color = 'hsl(var(--primary))',
  syncId,
  band = false,
  className = 'h-72',
}: TrendChartProps) {
  const yDomain = getYDomain(data, minSpan);
  // Unique per chart, since several can share a page.
  const gradientId = `trendGradient${useId().replace(/:/g, '')}`;

  return (
    <div className={`${className} w-full`}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart
          data={data}
          syncId={syncId}
          margin={CHART_MARGIN}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="5%"
                stopColor={color}
                stopOpacity={0.3}
              />
              <stop
                offset="95%"
                stopColor={color}
                stopOpacity={0}
              />
            </linearGradient>
          </defs>
          <CartesianGrid
            strokeDasharray="4 4"
            stroke="hsl(var(--border))"
            vertical={false}
          />
          <XAxis
            dataKey="date"
            tick={AXIS_TICK}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            domain={yDomain}
            allowDecimals={false}
            tick={AXIS_TICK}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{stroke: 'hsl(var(--muted))', strokeWidth: 1}}
            contentStyle={TOOLTIP_STYLE}
          />
          <Area
            type="monotone"
            dataKey="value"
            name={name}
            unit={unit && (unit === '%' ? unit : ` ${unit}`)}
            stroke={color}
            strokeWidth={3}
            fill={`url(#${gradientId})`}
            dot={{r: 4, strokeWidth: 2, fill: 'hsl(var(--card))'}}
            activeDot={{r: 6}}
          />
          {/* A bar series, empty and hidden, gives the axis a bar chart's
              slots, ticks and hover. */}
          {band && <Bar dataKey="band" tooltipType="none" legendType="none" />}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
