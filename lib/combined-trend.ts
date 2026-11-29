import {averageNumbers, Decimal, subtractNumbers, sumNumbers} from './decimal';
import {dayWindows, ROLLING_AVERAGE_DAYS, TREND_WEEKS, type DayWindow} from './body-metrics';
import {KCAL_PER_KG} from './tdee';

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
  /**
   * Change in average weight from the window just before, in kg. Null unless
   * both have weigh-ins, so a gap never passes for a week's change.
   */
  weightChange: number | null;
  /**
   * The weight change the window's calories imply at maintenance, in kg.
   * Null without calories or a maintenance figure.
   */
  expectedChange: number | null;
  /** Each body metric's average by metric id; null for a window with none. */
  metrics: Record<string, number | null>;
};

/**
 * Weight change over a week of eating `avgCalories` a day at `maintenance`,
 * at KCAL_PER_KG: 500 kcal a day under maintenance is about -0.45 kg a week.
 */
export function expectedWeeklyChange(avgCalories: number, maintenance: number): number {
  return new Decimal(avgCalories)
    .minus(maintenance)
    .times(ROLLING_AVERAGE_DAYS)
    .div(KCAL_PER_KG)
    .toNumber();
}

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
  maintenance = null,
  weeks = TREND_WEEKS,
}: {
  /** Food entries' calories; several on a date are that day's total. */
  calories: DatedValue[];
  /** Weigh-ins in kg. */
  weights: DatedValue[];
  /** Body metric entries by metric id. */
  metrics?: Record<string, DatedValue[]>;
  today: string;
  /** Maintenance calories, for expectedChange. */
  maintenance?: number | null;
  weeks?: number;
}): CombinedWeek[] {
  const rows = dayWindows(today, weeks).map((window) => {
    const days = new Map<string, number[]>();
    for (const {value, date} of calories) {
      if (inWindow(date, window)) days.set(date, [...(days.get(date) ?? []), value]);
    }
    const dailyTotals = [...days.values()].map((values) => sumNumbers(values));
    const weekWeights = weights.filter(({date}) => inWindow(date, window));
    const avgCalories = averageNumbers(dailyTotals);
    return {
      ...window,
      calories: avgCalories,
      foodDays: dailyTotals.length,
      weight: averageNumbers(weekWeights.map(({value}) => value)),
      weighIns: weekWeights.length,
      expectedChange:
        avgCalories === null || maintenance === null
          ? null
          : expectedWeeklyChange(avgCalories, maintenance),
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

  return rows.slice(0, last + 1).map((row, i, kept) => {
    const before = kept[i + 1]?.weight ?? null;
    return {
      ...row,
      weightChange:
        row.weight === null || before === null ? null : subtractNumbers(row.weight, before),
    };
  });
}
