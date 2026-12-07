import {format} from 'date-fns';
import {toZoned} from '@/lib/timezone';
import {rollingAverages} from '@/lib/body-metrics';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {TrendChart} from '@/components/trend-chart';
import {RollingAverage} from '@/components/rolling-average';
import {WeightDeleteButton} from '@/components/weight-delete-button';
import {AddLogButton} from '@/components/quick-log';
import type {TrackedMetric} from '@/lib/body-metrics';

/** Entries visible before the list scrolls. */
const VISIBLE_ENTRIES = 5;

type MeasurementCardProps = {
  title: string;
  /** Shown after the title, e.g. "cm". */
  unit?: string;
  /** Newest first. */
  entries: {id: string; value: number; loggedAt: Date}[];
  /** Every entry from the last 14 days, for the 7-day average and its change. */
  history: {value: number; loggedAt: Date}[];
  timeZone: string;
  /** Start of today in the user's timezone; the same one `history` was fetched for. */
  todayStart: Date;
  formatValue: (value: number) => string;
  /** Decimals shown in the 7-day average. */
  decimals: number;
  /** Which way is good, for colouring the average's change. */
  direction?: string;
  /** Y-axis span for the chart; see TrendChart. */
  minSpan: number;
  /** API route that deletes an entry by `?id=`. */
  deleteEndpoint: string;
  /** What an entry is called in delete prompts, e.g. "weight entry". */
  entryName: string;
  emptyText: string;
  /** Every active metric; the dialog picks out `field`. */
  bodyMetrics: TrackedMetric[];
  /** The field the add dialog shows: 'weight' or this metric's id. */
  field: string;
};

/**
 * Trend chart over a list of entries, the same for weight and every body
 * measurement. The list shows five entries and scrolls for the rest.
 */
export function MeasurementCard({
  title,
  unit,
  entries,
  history,
  timeZone,
  todayStart,
  formatValue,
  decimals,
  direction,
  minSpan,
  deleteEndpoint,
  entryName,
  emptyText,
  bodyMetrics,
  field,
}: MeasurementCardProps) {
  const day = (date: Date, pattern: string) =>
    format(toZoned(date, timeZone), pattern);
  const chartData = entries
    .slice()
    .reverse()
    .map((entry) => ({date: day(entry.loggedAt, 'MMM dd'), value: entry.value}));
  const scrolls = entries.length > VISIBLE_ENTRIES;
  // Like the food and exercise logs, only today's entries can be deleted.
  const today = day(todayStart, 'yyyy-MM-dd');
  const {avg, prevAvg} = rollingAverages(history, todayStart);

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-3 space-y-0">
        <div className="space-y-1.5">
          <CardTitle>
            {title}
            {unit && (
              <>
                  {' '}
                  <span className="text-base font-normal text-muted-foreground">
                    ({unit})
                  </span>
          </>
            )}
          </CardTitle>
          {avg !== null && (
            <CardDescription>
              <RollingAverage
                avg={avg}
                prevAvg={prevAvg}
                unit={unit ?? ''}
                decimals={decimals}
                direction={direction}
              />
            </CardDescription>
          )}
        </div>
        <AddLogButton
          panel="body"
          label={`Add ${title.toLowerCase()}`}
          bodyMetrics={bodyMetrics}
          bodyField={field}
        />
      </CardHeader>
      <CardContent className="space-y-4">
        {entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">{emptyText}</p>
        ) : (
          <>
          <TrendChart
            data={chartData}
            minSpan={minSpan}
            unit={unit}
            name={title.toLowerCase()}
            className="h-56"
          />
          {/* Five rows of h-12 plus gaps, with part of the sixth showing so
              it's clear the list scrolls. */}
          <div
            className={scrolls ? 'max-h-[19rem] overflow-y-auto pr-1' : undefined}
            tabIndex={scrolls ? 0 : undefined}
            role={scrolls ? 'region' : undefined}
            aria-label={scrolls ? `${title} entries` : undefined}
          >
            <ul className="space-y-2">
              {entries.map((entry) => {
                const date = day(entry.loggedAt, 'MMM dd, yyyy');
                return (
                  <li
                    key={entry.id}
                    className="flex h-12 items-center justify-between rounded-xl border border-border/50 bg-muted/30 pl-4 pr-1 transition-colors hover:bg-muted/50"
                  >
                    <p className="font-semibold">{formatValue(entry.value)}</p>
                    <div className="flex items-center gap-2">
                      <time
                        dateTime={entry.loggedAt.toISOString()}
                        className="text-right leading-tight"
                      >
                        <span className="block text-sm text-muted-foreground">
                          {date}
                        </span>
                        <span className="block text-xs text-muted-foreground/70">
                          {day(entry.loggedAt, 'h:mm a')}
                        </span>
                      </time>
                      <WeightDeleteButton
                        entryId={entry.id}
                        endpoint={deleteEndpoint}
                        label={`${entryName} from ${date}`}
                        disabled={day(entry.loggedAt, 'yyyy-MM-dd') !== today}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
