'use client';

import {useEffect, useMemo, useRef, useState} from 'react';
import {useRouter} from 'next/navigation';
import {AlertTriangle} from 'lucide-react';
import {FoodBasisBadge, type SavedFood} from '@/components/food-basis-badge';
import {
  EstimateButton,
  EstimateNote,
  useFoodEstimate,
  type HealthAlert,
} from '@/components/food-estimate';
import {
  EMPTY_VALUES,
  NutritionFields,
  SATURATED_FAT_ERROR,
  toNutrition,
  toValues,
} from '@/components/nutrition-fields';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {Card, CardContent, CardHeader, CardTitle} from '@/components/ui/card';
import {
  describeAmounts,
  matchFoodName,
  nutritionOf,
  parseFoodText,
  splitMeal,
} from '@/lib/food-amount';

/** A per-100 g food and how much of it is in this entry. */
type PickedAmount = {food: SavedFood; grams: number};

const MAX_SUGGESTIONS = 8;

/** Saved foods that fit the typed text, best first; only per-100 g ones in a meal. */
function suggestFoods(savedFoods: SavedFood[], query: string, inMeal: boolean) {
  const text = query.trim().toLowerCase();
  // "25g rice" looks for "rice": the weight isn't part of the food's name.
  const {name: foodName, grams} = parseFoodText(query);

  function matches(item: SavedFood) {
    if (!item.per100g) {
      // A serve has no weight, so it can't be part of a weighed meal.
      if (inMeal) return false;
      return text ? item.name.toLowerCase().includes(text) : item.isPinned;
    }
    if (!foodName) return inMeal || item.isPinned || grams !== null;
    const match = matchFoodName(foodName, item.name);
    // With several foods typed, a loose match would replace them all.
    return match === 'loose'
      ? grams !== null && !foodName.includes(',')
      : match !== null;
  }
  const isExact = (item: SavedFood) =>
    Boolean(item.per100g) && matchFoodName(foodName, item.name) === 'exact';

  return savedFoods
    .filter(matches)
    .sort((a, b) => {
      if (isExact(a) !== isExact(b)) return isExact(a) ? -1 : 1;
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return a.name.localeCompare(b.name);
    })
    .slice(0, MAX_SUGGESTIONS);
}

/** What picking the item logs, or its calories as saved without a weight. */
function describeSuggestion(item: SavedFood, grams: number | null) {
  return item.per100g && grams !== null
    ? `${grams} g · ${nutritionOf([{food: item, grams}]).calories} kcal`
    : `${item.calories} kcal`;
}

type FoodFormProps = {
  onLogCreated?: () => void;
  aiEnabled?: boolean;
  /** Shown under the title, e.g. a link to past logs. */
  headerAction?: React.ReactNode;
};

/** Logs food eaten now. Saved foods are only read here; the Foods page manages them. */
export function FoodForm({
  onLogCreated,
  aiEnabled,
  headerAction,
}: FoodFormProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [savedFoods, setSavedFoods] = useState<SavedFood[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [values, setValues] = useState(EMPTY_VALUES);
  // The numbers follow the weights in the name ("76g Rice"), until typed over.
  const [weighed, setWeighed] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [healthAlert, setHealthAlert] = useState<HealthAlert | null>(null);
  const ai = useFoodEstimate();
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch('/api/saved-food')
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setSavedFoods(data);
        }
      })
      .catch(() => {
        // ignore fetch errors
      });
  }, []);

  const weighedFoods = useMemo(
    () => savedFoods.filter((item) => item.per100g),
    [savedFoods],
  );
  const meal = splitMeal(name, weighedFoods);
  const isWeighedMeal = weighed && meal.amounts.length > 0 && !meal.rest;
  const {before, query} = splitForSearch();
  const typed = parseFoodText(query);
  // Nothing to suggest once every weight has its food.
  const suggestions =
    isWeighedMeal && !meal.open ? [] : suggestFoods(savedFoods, query, before.length > 0);

  /** The foods already in the entry, and the text to suggest foods for. */
  function splitForSearch(): {before: PickedAmount[]; query: string} {
    if (meal.rest || meal.open) return {before: meal.amounts, query: meal.rest};
    // Typed out in full but not picked yet, so still suggest the last food.
    const last = meal.amounts.at(-1);
    return last && !weighed
      ? {before: meal.amounts.slice(0, -1), query: describeAmounts([last])}
      : {before: meal.amounts, query: ''};
  }

  function clearForm() {
    setName('');
    setValues(EMPTY_VALUES);
    setWeighed(false);
    setShowSuggestions(false);
    setError(null);
    setHealthAlert(null);
    ai.reset();
  }

  /** Adds a per-100 g food to the entry; 100 g, ready to type over, if no weight was given. */
  function addAmount(food: SavedFood) {
    const added = {food, grams: typed.grams ?? 100};
    const amounts = [...before, added];
    clearForm();
    setName(describeAmounts(amounts));
    setValues(toValues(nutritionOf(amounts)));
    setWeighed(true);
    if (typed.grams !== null) return;
    // Once the new name is in the input.
    setTimeout(() => {
      const input = nameRef.current;
      if (!input) return;
      const start = input.value.length - describeAmounts([added]).length;
      input.focus();
      input.setSelectionRange(start, start + String(added.grams).length);
    });
  }

  function applySuggestion(item: SavedFood) {
    if (item.per100g) {
      addAmount(item);
      return;
    }
    clearForm();
    setName(item.name);
    setValues(toValues(item));
  }

  /** Enter picks the food when a weight was typed and only one food fits. */
  function handleNameKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter' || typed.grams === null) return;
    const byMatch = (wanted: string) =>
      suggestions.filter(
        (item) => item.per100g && matchFoodName(typed.name, item.name) === wanted,
      );
    const [exact] = byMatch('exact');
    const partial = byMatch('partial');
    const match = exact ?? (partial.length === 1 ? partial[0] : undefined);
    if (!match) return;
    event.preventDefault();
    applySuggestion(match);
  }

  function handleNameChange(event: React.ChangeEvent<HTMLInputElement>) {
    const text = event.target.value;
    setName(text);
    if (weighed) {
      // Empty while part of the meal is unknown, so half of it can't be logged.
      const {amounts, rest} = splitMeal(text, weighedFoods);
      setValues(amounts.length > 0 && !rest ? toValues(nutritionOf(amounts)) : EMPTY_VALUES);
    }
    setShowSuggestions(true);
    setHealthAlert(null);
  }

  async function estimateWithAi() {
    setHealthAlert(null);
    setShowSuggestions(false);
    const estimate = await ai.estimate(name.trim());
    if (!estimate) return;
    setName(estimate.name);
    setValues(toValues(estimate));
    setWeighed(false);
    setHealthAlert(estimate.healthAlert ?? null);
    setError(null);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const nutrition = toNutrition(values);
    if (nutrition.saturatedFat > nutrition.fat) {
      setError(SATURATED_FAT_ERROR);
      return;
    }
    setError(null);

    setLoading(true);
    const response = await fetch('/api/food', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        name: isWeighedMeal ? describeAmounts(meal.amounts) : name.trim(),
        ...nutrition,
        healthAlert,
      }),
    });
    setLoading(false);

    if (response.ok) {
      clearForm();
      onLogCreated?.();
      router.refresh();
    }
  }

  let placeholder = aiEnabled ? 'e.g. 2 eggs on toast with butter' : undefined;
  if (weighedFoods.length > 0) placeholder = `e.g. 76g ${weighedFoods[0].name}`;

  return (
    <Card>
      <CardHeader className="pr-14">
        <CardTitle>Log food</CardTitle>
        {headerAction}
      </CardHeader>
      <CardContent>
        <form id="food-form" onSubmit={handleSubmit} className="space-y-4">
          <div className="flex flex-col space-y-2">
            <Label htmlFor="name">Food name</Label>
            <div className="relative">
              <div className="flex gap-2">
                <Input
                  ref={nameRef}
                  id="name"
                  name="name"
                  value={name}
                  onChange={handleNameChange}
                  onKeyDown={handleNameKeyDown}
                  onFocus={() => setShowSuggestions(true)}
                  onBlur={() =>
                    setTimeout(() => setShowSuggestions(false), 150)
                  }
                  placeholder={placeholder}
                  autoComplete="off"
                  className="min-w-0 flex-1"
                  required
                />
                {aiEnabled && (
                  <EstimateButton
                    state={ai}
                    disabled={!name.trim()}
                    onClick={() => void estimateWithAi()}
                  />
                )}
              </div>
              {showSuggestions && suggestions.length > 0 && (
                <ul className="absolute top-full z-20 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-border/50 bg-background shadow-lg">
                  {suggestions.map((item) => (
                    <li
                      key={item.id}
                      onMouseDown={(event) => {
                        event.preventDefault();
                        applySuggestion(item);
                      }}
                      className="flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-sm hover:bg-muted/50"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">
                          {item.isPinned && '📌 '}
                          {item.name}
                        </span>
                        <span className="block text-xs text-muted-foreground tabular-nums">
                          {describeSuggestion(item, typed.grams)}
                        </span>
                      </span>
                      <FoodBasisBadge per100g={item.per100g} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {weighed && (
              <p className="text-xs text-muted-foreground">
                {meal.rest
                  ? `Pick a saved food for "${meal.rest}", or enter the numbers yourself.`
                  : 'Change the grams and the numbers update. Add a comma for another food.'}
              </p>
            )}
            <EstimateNote state={ai} />
            {healthAlert && (
              <div
                role="alert"
                className={
                  healthAlert.level === 'avoid'
                    ? 'flex gap-2 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300'
                    : 'flex gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200'
                }
              >
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                <p>
                  <span className="font-medium">Heads up: </span>
                  {healthAlert.message}
                </p>
              </div>
            )}
          </div>
          <NutritionFields
            values={values}
            onChange={(next) => {
              setValues(next);
              setWeighed(false);
            }}
            error={error}
          />
          <Button type="submit" disabled={loading} className="w-full">
            {loading ? 'Saving...' : 'Log food'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
