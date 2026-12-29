// One-line takeaways for the dashboard's "This week" charts.

type DayTotal = {
  /** User-local yyyy-MM-dd. */
  date: string;
  value: number;
};

const plural = (count: number, noun: string) => (count === 1 ? noun : `${noun}s`);

/**
 * How many logged days met the goal, e.g. "Within your 2,200 kcal goal on 4 of
 * 6 logged days". A `limit` is met by staying at or under it, a `target` by
 * reaching it. Today is left out, since it's still being logged.
 */
export function goalTakeaway(
  loggedDays: readonly DayTotal[],
  {today, goal, unit, kind}: {today: string; goal: number; unit: string; kind: 'limit' | 'target'},
): string {
  const days = loggedDays.filter(({date}) => date !== today);
  if (days.length === 0) return 'No full day logged yet this week';
  const met = days.filter(({value}) => (kind === 'limit' ? value <= goal : value >= goal));
  const start = kind === 'limit' ? 'Within' : 'Reached';
  return `${start} your ${goal.toLocaleString('en-US')} ${unit} goal on ${met.length} of ${days.length} logged ${plural(days.length, 'day')}`;
}

/** How much of the plan was done; what's still left of today's doesn't count against it. */
export function exerciseTakeaway(
  days: readonly {done: number; missed: number; extra: number}[],
): string {
  const sum = (key: 'done' | 'missed' | 'extra') =>
    days.reduce((total, day) => total + day[key], 0);
  const [done, extra] = [sum('done'), sum('extra')];
  const due = done + sum('missed');
  if (due === 0) {
    return extra === 0
      ? 'Nothing done or missed yet this week'
      : `${extra} extra ${plural(extra, 'exercise')} done`;
  }
  const plan = `${done} of ${due} planned ${plural(due, 'exercise')} done`;
  return extra === 0 ? plan : `${plan}, plus ${extra} extra`;
}

/** "today", "yesterday", "5 days ago" or, from two weeks, "7 weeks ago". */
export function formatDaysAgo(days: number): string {
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return days < 14 ? `${days} days ago` : `${Math.floor(days / 7)} weeks ago`;
}
