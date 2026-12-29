'use client';

import {useState, type ReactNode} from 'react';
import {Card, CardContent, CardHeader, CardTitle} from '@/components/ui/card';
import {Toggler} from '@/components/ui/toggler';

export type WeekView = {
  value: string;
  label: string;
  /** What the chart shows, in a sentence. */
  takeaway: string;
  /** A second line under it, e.g. the average. */
  detail?: ReactNode;
  chart: ReactNode;
};

/** The last seven days, one chart at a time. */
export function WeekCard({views}: {views: readonly WeekView[]}) {
  const [value, setValue] = useState(views[0].value);
  const shown = views.find((view) => view.value === value) ?? views[0];

  return (
    <Card>
      <CardHeader className="gap-4 space-y-0 sm:flex-row sm:items-center sm:justify-between">
        <CardTitle>This week</CardTitle>
        <Toggler
          name="week-view"
          label="Weekly chart"
          options={views}
          value={shown.value}
          onChange={setValue}
          className="w-full sm:w-96"
        />
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <p className="font-medium">{shown.takeaway}</p>
          {shown.detail && (
            <p className="text-sm text-muted-foreground">{shown.detail}</p>
          )}
        </div>
        {shown.chart}
      </CardContent>
    </Card>
  );
}

/** Fills a chart's space when there's nothing to draw. */
export function EmptyChart({children}: {children: ReactNode}) {
  return (
    <div className="flex h-72 items-center justify-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}
