import {format, parseISO, subDays} from 'date-fns';
import {z} from 'zod';
import {
  averageNumbers,
  Decimal,
  roundNumber,
  subtractNumbers,
  sumNumbers,
} from './decimal';

// Optional body measurements beyond weight. Presets give common ones a stable
// key so reports and the AI know what they mean; users can also add their own
// label and unit. Kept free of the database so client components can import it.

export const METRIC_DIRECTIONS = ['down', 'up', 'neutral'] as const;
/** Which way is good: "down" = lower is better. */
export type MetricDirection = (typeof METRIC_DIRECTIONS)[number];

export const DIRECTION_LABELS: Record<MetricDirection, string> = {
  down: 'Lower is better',
  up: 'Higher is better',
  neutral: 'Neither',
};

type Preset = {
  label: string;
  /** First is the default. */
  units: readonly string[];
  direction: MetricDirection;
  decimals: number;
  min: number;
  max: number;
};

const LENGTH = {units: ['cm', 'in'], decimals: 1, min: 1, max: 300} as const;

export const BODY_METRIC_PRESETS = {
  body_fat: {
    label: 'Body fat',
    units: ['%'],
    direction: 'down',
    decimals: 1,
    min: 1,
    max: 75,
  },
  muscle_mass: {
    label: 'Muscle mass',
    units: ['%', 'kg', 'lb'],
    direction: 'up',
    decimals: 1,
    min: 1,
    max: 400,
  },
  waist: {label: 'Waist', direction: 'down', ...LENGTH},
  hips: {label: 'Hips', direction: 'neutral', ...LENGTH},
  chest: {label: 'Chest', direction: 'neutral', ...LENGTH},
  visceral_fat: {
    label: 'Visceral fat',
    units: ['level'],
    direction: 'down',
    decimals: 0,
    min: 1,
    max: 60,
  },
  resting_hr: {
    label: 'Resting heart rate',
    units: ['bpm'],
    direction: 'down',
    decimals: 0,
    min: 20,
    max: 250,
  },
} as const satisfies Record<string, Preset>;

export type BodyMetricPresetKey = keyof typeof BODY_METRIC_PRESETS;

export function isPresetKey(key: unknown): key is BodyMetricPresetKey {
  return typeof key === 'string' && Object.hasOwn(BODY_METRIC_PRESETS, key);
}

/** The BodyMetric fields the UI needs. */
export type TrackedMetric = {
  id: string;
  key: string | null;
  label: string;
  unit: string;
  direction: string;
  decimals: number;
};

/** Just the TrackedMetric fields, e.g. without logs, for client components. */
export function toTrackedMetric(metric: TrackedMetric): TrackedMetric {
  const {id, key, label, unit, direction, decimals} = metric;
  return {id, key, label, unit, direction, decimals};
}

/** Input step for a metric, e.g. "0.1" for one decimal. */
export function metricStep(decimals: number) {
  return decimals > 0 ? (1 / 10 ** decimals).toFixed(decimals) : '1';
}

/** Active metrics a user can track at once. */
export const MAX_ACTIVE_METRICS = 15;
/** Upper bound for custom metric values, which have no preset range. */
const CUSTOM_MAX = 100_000;

const presetSchema = z.object({key: z.string(), unit: z.string().optional()}).strict();
const customSchema = z
  .object({
    label: z.string().trim().min(1).max(40),
    unit: z.string().trim().min(1).max(12),
    direction: z.enum(METRIC_DIRECTIONS),
  })
  .strict();

/** Fields for a new BodyMetric row, from a create request. */
export type MetricDefinition = {
  key: BodyMetricPresetKey | null;
  label: string;
  unit: string;
  direction: MetricDirection;
  decimals: number;
};

/**
 * Parses a request to track a preset (`{key, unit?}`) or a custom metric
 * (`{label, unit, direction}`). Null when invalid, including a unit the preset
 * doesn't offer.
 */
export function parseMetricDefinition(body: unknown): MetricDefinition | null {
  const preset = presetSchema.safeParse(body);
  if (preset.success) {
    const {key, unit} = preset.data;
    if (!isPresetKey(key)) return null;
    const def: Preset = BODY_METRIC_PRESETS[key];
    const chosen = unit ?? def.units[0];
    if (!def.units.includes(chosen)) return null;
    return {key, label: def.label, unit: chosen, direction: def.direction, decimals: def.decimals};
  }

  const custom = customSchema.safeParse(body);
  if (!custom.success) return null;
  return {key: null, ...custom.data, decimals: 1};
}

/** Each convertible unit's size in its dimension's base unit (cm or kg). */
const UNIT_SIZES: Record<string, {dimension: string; size: string}> = {
  cm: {dimension: 'length', size: '1'},
  in: {dimension: 'length', size: '2.54'},
  kg: {dimension: 'mass', size: '1'},
  lb: {dimension: 'mass', size: '0.45359237'},
};

/** Whether values in one unit can be converted to another. */
export function canConvertUnit(from: string, to: string) {
  return (
    from === to ||
    (UNIT_SIZES[from] !== undefined &&
      UNIT_SIZES[from].dimension === UNIT_SIZES[to]?.dimension)
  );
}

/**
 * A value moved between convertible units, rounded to `decimals`. Check
 * canConvertUnit first.
 */
export function convertUnitValue(
  value: number,
  from: string,
  to: string,
  decimals: number,
) {
  if (from === to) return value;
  return roundNumber(
    new Decimal(value).times(UNIT_SIZES[from].size).div(UNIT_SIZES[to].size),
    decimals,
  );
}

export const metricLogSchema = z.object({
  entries: z
    .array(z.object({metricId: z.string().min(1), value: z.number()}))
    .min(1)
    .max(MAX_ACTIVE_METRICS)
    .refine(
      (entries) => new Set(entries.map((e) => e.metricId)).size === entries.length,
      'Each metric can be logged once per entry',
    ),
});

/** One value the coach proposes logging, with what its card needs to show it. */
export const metricEntrySchema = z.object({
  metricId: z.string().min(1),
  label: z.string(),
  unit: z.string(),
  decimals: z.number().int().min(0),
  value: z.number(),
});

/** The range a metric's values must fall in. */
export function metricRange(metric: {key: string | null}): {min: number; max: number} {
  if (isPresetKey(metric.key)) {
    const {min, max} = BODY_METRIC_PRESETS[metric.key];
    return {min, max};
  }
  return {min: 0, max: CUSTOM_MAX};
}

export function isValidMetricValue(metric: {key: string | null}, value: number) {
  const {min, max} = metricRange(metric);
  return Number.isFinite(value) && value >= min && value <= max;
}

/** Rounds to the metric's decimals, dropping trailing zeros. */
export function roundMetricValue(value: number, decimals: number) {
  return roundNumber(value, decimals);
}

/**
 * avg - prevAvg, from each rounded to the metric's decimals so the change
 * matches the values shown beside it; null without a baseline.
 */
export function metricChange(
  avg: number | null,
  prevAvg: number | null,
  decimals: number,
): number | null {
  return avg === null || prevAvg === null
    ? null
    : subtractNumbers(roundNumber(avg, decimals), roundNumber(prevAvg, decimals));
}

export function formatMetricValue(
  value: number,
  metric: {unit: string; decimals: number},
) {
  const rounded = roundMetricValue(value, metric.decimals);
  return metric.unit === '%' ? `${rounded}%` : `${rounded} ${metric.unit}`;
}

/** Signed change with the metric's unit, e.g. "-1.5 cm". */
export function formatMetricChange(
  change: number,
  metric: {unit: string; decimals: number},
) {
  const sign = change > 0 ? '+' : '';
  return `${sign}${formatMetricValue(change, metric)}`;
}

/** Days in the rolling average, today included. */
export const ROLLING_AVERAGE_DAYS = 7;

/**
 * Average of the entries from the last seven days, today included, beside the
 * seven days before for the change. Null for a window with no entries.
 * `todayStart` is the start of today in the user's timezone.
 */
export function rollingAverages(
  entries: {value: number; loggedAt: Date}[],
  todayStart: Date,
): {avg: number | null; prevAvg: number | null} {
  const start = subDays(todayStart, ROLLING_AVERAGE_DAYS - 1);
  const prevStart = subDays(start, ROLLING_AVERAGE_DAYS);
  const current: number[] = [];
  const previous: number[] = [];
  for (const {value, loggedAt} of entries) {
    if (loggedAt >= start) current.push(value);
    else if (loggedAt >= prevStart) previous.push(value);
  }
  return {avg: averageNumbers(current), prevAvg: averageNumbers(previous)};
}

/** Seven-day windows in a measurement's weekly trend, about three months. */
export const TREND_WEEKS = 12;

export type WeeklyAverage = {
  /** Start of the window's first day in the user's timezone. */
  start: Date;
  /** Start of the window's last day; today for the newest. */
  end: Date;
  /** Null when nothing was logged in the window. */
  avg: number | null;
  count: number;
};

/**
 * Back-to-back seven-day windows, newest first: today and the six days before,
 * then the seven days before those, and so on, so the newest matches
 * rollingAverages. Empty windows older than the oldest entry are left out.
 * `todayStart` is the start of today in the user's timezone.
 */
export function weeklyAverages(
  entries: {value: number; loggedAt: Date}[],
  todayStart: Date,
  weeks = TREND_WEEKS,
): WeeklyAverage[] {
  const windows = Array.from({length: weeks}, (_, i) => ({
    start: subDays(todayStart, ROLLING_AVERAGE_DAYS * (i + 1) - 1),
    end: subDays(todayStart, ROLLING_AVERAGE_DAYS * i),
    values: [] as number[],
  }));
  for (const {value, loggedAt} of entries) {
    // Windows are newest first, so the first that starts by then holds it.
    windows.find((window) => loggedAt >= window.start)?.values.push(value);
  }
  let last = windows.length - 1;
  while (last >= 0 && windows[last].values.length === 0) last--;
  return windows.slice(0, last + 1).map(({start, end, values}) => ({
    start,
    end,
    avg: averageNumbers(values),
    count: values.length,
  }));
}

/** Seven days of user-local yyyy-MM-dd dates, both ends included. */
export type DayWindow = {start: string; end: string};

/**
 * Back-to-back seven-day windows before `today`, newest first: the seven days
 * before today, then the seven before those, and so on, so the newest matches
 * dailyRollingAverages. Today is left out since it's still being logged. Food's
 * weekly trend and the Trends tab share these, so a week's intake and its
 * weigh-ins cover the same days; weeklyAverages counts today instead, since a
 * weigh-in is complete once logged.
 */
export function dayWindows(today: string, weeks = TREND_WEEKS): DayWindow[] {
  const shift = (days: number) => format(subDays(parseISO(today), days), 'yyyy-MM-dd');
  return Array.from({length: weeks}, (_, i) => ({
    start: shift(ROLLING_AVERAGE_DAYS * (i + 1)),
    end: shift(ROLLING_AVERAGE_DAYS * i + 1),
  }));
}

/**
 * Average daily total of entries over the seven days before `today`, beside
 * the seven days before those. Today is left out since it's still being
 * logged, and only days with entries count: a day with nothing logged wasn't
 * tracked, not zero. Dates are user-local yyyy-MM-dd.
 */
export function dailyRollingAverages(
  entries: {value: number; date: string}[],
  today: string,
): {avg: number | null; prevAvg: number | null} {
  const start = format(subDays(parseISO(today), ROLLING_AVERAGE_DAYS), 'yyyy-MM-dd');
  const prevStart = format(subDays(parseISO(start), ROLLING_AVERAGE_DAYS), 'yyyy-MM-dd');
  const totals = new Map<string, number[]>();
  for (const {value, date} of entries) {
    if (date < prevStart || date >= today) continue;
    totals.set(date, [...(totals.get(date) ?? []), value]);
  }
  const current: number[] = [];
  const previous: number[] = [];
  for (const [date, values] of totals) {
    (date >= start ? current : previous).push(sumNumbers(values));
  }
  return {avg: averageNumbers(current), prevAvg: averageNumbers(previous)};
}

/** Whether a change is good, bad or neither, given the metric's direction. */
export function changeTone(
  change: number,
  direction: string,
): 'good' | 'bad' | 'neutral' {
  if (change === 0 || direction === 'neutral') return 'neutral';
  const better = direction === 'down' ? change < 0 : change > 0;
  return better ? 'good' : 'bad';
}

/**
 * Minimum visible Y-axis span for a metric's chart, so small fluctuations
 * aren't stretched into dramatic swings. Weight uses 10.
 */
export function chartMinSpan(unit: string) {
  switch (unit) {
    case 'kg':
    case 'lb':
    case 'bpm':
    case '%':
      return 10;
    case 'cm':
      return 5;
    case 'in':
      return 2;
    default:
      return 1;
  }
}
