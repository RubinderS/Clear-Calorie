export const macroColors: Record<string, string> = {
  Protein: '#8b5cf6',
  Carbs: '#3b82f6',
  Fat: '#f59e0b',
  'Saturated Fat': '#c2410c',
};

/** The Trends tab's two sources; see --chart-food in globals.css. */
export const trendColors = {
  food: 'var(--chart-food)',
  weight: 'var(--chart-weight)',
};

// Validated together for CVD separation and contrast on light and dark cards.
export const exerciseColors = {
  done: '#16a34a',
  /** Still to do today; outlined in `done`, so it isn't told apart by colour alone. */
  left: 'hsl(var(--primary) / 12%)',
  missed: 'hsl(var(--muted-foreground) / 30%)',
  extra: '#6366f1',
};
