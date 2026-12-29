const STEPS = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];

/** Evenly spaced round ticks from zero, the last at or above `max`. */
export function ticksUpTo(max: number, count = 4): number[] {
  const raw = Math.max(max, 1) / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = (STEPS.find((s) => s * magnitude >= raw) ?? 10) * magnitude;
  // Rounded, so a step like 0.3 doesn't drift.
  return Array.from({length: count + 1}, (_, i) => Number((i * step).toPrecision(6)));
}
