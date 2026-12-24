import {Scale} from 'lucide-react';
import type {Nutrition} from '@/lib/food-amount';

/** A food from the user's Foods page. */
export type SavedFood = Nutrition & {
  id: string;
  name: string;
  /** Nutrition is per 100 g, logged by weight, rather than for one serve. */
  per100g: boolean | null;
  isPinned: boolean;
};

/** Whether a food's numbers are per 100 g or per serve. */
export function FoodBasisBadge({per100g}: Pick<SavedFood, 'per100g'>) {
  return per100g ? (
    <span className="flex shrink-0 items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium">
      <Scale className="size-3 text-primary" aria-hidden="true" />
      Per 100 g
    </span>
  ) : (
    <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
      Per serve
    </span>
  );
}
