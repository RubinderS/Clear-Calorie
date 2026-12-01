import {averageNumbers, sumNumbers} from './decimal';
import {dayWindows, TREND_WEEKS, type DayWindow} from './body-metrics';

// Calories beside weight and body measurements, week by week, for the Logs
// page's Trends tab. Every series uses dayWindows, the seven-day windows that
// end yesterday, so a week's intake and its weigh-ins cover the same days.
// Kept free of the database so client components can import it.

/** One entry on a user-local yyyy-MM-dd date. */
export type DatedValue = {value: number; date: string};

export type CombinedWeek = DayWindow & {
  /** Average daily calories over the days with food logged; null with none. */
  calories: number | null;
  /** Days in the window with food logged. */
  foodDays: number;
  /** Average of the window's weigh-ins in kg; null with none. */
  weight: number | null;
  weighIns: number;
  /** Each body metric's average by metric id; null for a window with none. */
  metrics: Record<string, number | null>;
};

const inWindow = (date: string, {start, end}: DayWindow) => date >= start && date <= end;

/**
 * Calories, weight and body metrics for each of dayWindows, newest first.
 * Calories are daily totals averaged over the days with food logged, as in
 * the food log's trend; weight and metrics average their entries. Entries
 * outside the windows, today's included, are ignored, and empty windows older
 * than the oldest entry of any kind are left out.
 */
export function combinedWeeks({
  calories,
  weights,
  metrics = {},
  today,
  weeks = TREND_WEEKS,
}: {
  /** Food entries' calories; several on a date are that day's total. */
  calories: DatedValue[];
  /** Weigh-ins in kg. */
  weights: DatedValue[];
  /** Body metric entries by metric id. */
  metrics?: Record<string, DatedValue[]>;
  today: string;
  weeks?: number;
}): CombinedWeek[] {
  const rows = dayWindows(today, weeks).map((window) => {
    const days = new Map<string, number[]>();
    for (const {value, date} of calories) {
      if (inWindow(date, window)) days.set(date, [...(days.get(date) ?? []), value]);
    }
    const dailyTotals = [...days.values()].map((values) => sumNumbers(values));
    const weekWeights = weights.filter(({date}) => inWindow(date, window));
    return {
      ...window,
      calories: averageNumbers(dailyTotals),
      foodDays: dailyTotals.length,
      weight: averageNumbers(weekWeights.map(({value}) => value)),
      weighIns: weekWeights.length,
      metrics: Object.fromEntries(
        Object.entries(metrics).map(([id, entries]) => [
          id,
          averageNumbers(
            entries.filter(({date}) => inWindow(date, window)).map(({value}) => value),
          ),
        ]),
      ),
    };
  });

  const isEmpty = (row: (typeof rows)[number]) =>
    row.foodDays === 0 &&
    row.weighIns === 0 &&
    Object.values(row.metrics).every((value) => value === null);
  let last = rows.length - 1;
  while (last >= 0 && isEmpty(rows[last])) last--;

  return rows.slice(0, last + 1);
}
