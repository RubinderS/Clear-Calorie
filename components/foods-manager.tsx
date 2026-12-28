'use client';

import {useState} from 'react';
import {Pencil, Pin, Plus, Trash2} from 'lucide-react';
import {FoodBasisBadge, type SavedFood} from '@/components/food-basis-badge';
import {EstimateButton, EstimateNote, useFoodEstimate} from '@/components/food-estimate';
import {
  EMPTY_VALUES,
  NutritionFields,
  SATURATED_FAT_ERROR,
  toNutrition,
  toValues,
} from '@/components/nutrition-fields';
import {Button} from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {Dialog} from '@/components/ui/dialog';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {Toggler, type TogglerOption} from '@/components/ui/toggler';
import {parseFoodText, type Nutrition} from '@/lib/food-amount';
import {cn} from '@/lib/utils';

type Basis = 'per100g' | 'serve';

const BASES: TogglerOption<Basis>[] = [
  {value: 'per100g', label: 'Per 100 g'},
  {value: 'serve', label: 'Per serve'},
];

type FoodFields = Nutrition & Pick<SavedFood, 'name' | 'per100g' | 'isPinned'>;

/** Creates the food, or updates the one with this id; an error message if that failed. */
async function saveFood(
  {name, calories, protein, carbs, fat, saturatedFat, per100g, isPinned}: FoodFields,
  id?: string,
): Promise<{food: SavedFood} | {error: string}> {
  try {
    const response = await fetch('/api/saved-food', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        id,
        name,
        calories,
        protein,
        carbs,
        fat,
        saturatedFat,
        per100g: Boolean(per100g),
        isPinned,
      }),
    });
    const payload = await response.json().catch(() => null);
    if (response.ok && payload) return {food: payload};
    return {error: payload?.error ?? 'Failed to save food'};
  } catch {
    return {error: 'Failed to save food'};
  }
}

const byName = (a: SavedFood, b: SavedFood) => a.name.localeCompare(b.name);

/** The user's saved foods: add, edit, pin and delete. Logging happens elsewhere. */
export function FoodsManager({
  initialFoods,
  aiEnabled,
}: {
  initialFoods: SavedFood[];
  aiEnabled: boolean;
}) {
  const [foods, setFoods] = useState(() => [...initialFoods].sort(byName));
  // The coach can add foods while this page is open, which reloads it.
  const [loaded, setLoaded] = useState(initialFoods);
  if (loaded !== initialFoods) {
    setLoaded(initialFoods);
    setFoods([...initialFoods].sort(byName));
  }
  const [search, setSearch] = useState('');
  // The food being edited, 'new' for a new one, or null when closed.
  const [editing, setEditing] = useState<SavedFood | 'new' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const query = search.trim().toLowerCase();
  const shown = foods.filter((food) => food.name.toLowerCase().includes(query));

  function store(food: SavedFood) {
    setFoods((prev) =>
      [...prev.filter((item) => item.id !== food.id), food].sort(byName),
    );
  }

  async function togglePin(food: SavedFood) {
    setError(null);
    const result = await saveFood({...food, isPinned: !food.isPinned}, food.id);
    if ('food' in result) store(result.food);
    else setError(result.error);
  }

  async function remove(food: SavedFood) {
    if (
      !window.confirm(
        `Delete "${food.name}" from your foods? This cannot be undone. Existing food logs will not be affected.`,
      )
    ) {
      return;
    }
    setError(null);
    const response = await fetch(`/api/saved-food?id=${food.id}`, {
      method: 'DELETE',
    }).catch(() => null);
    if (response?.ok) setFoods((prev) => prev.filter((item) => item.id !== food.id));
    else setError('Failed to delete food');
  }

  return (
    <>
      <Card>
        <CardHeader className="gap-4 sm:flex-row sm:items-start sm:justify-between sm:space-y-0">
          <div className="space-y-1.5">
            <CardTitle>My foods</CardTitle>
            <CardDescription>
              Suggested when you log food. Pinned foods come first.
            </CardDescription>
          </div>
          <Button type="button" onClick={() => setEditing('new')} className="shrink-0">
            <Plus />
            Add food
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {foods.length > 0 && (
            <Input
              type="search"
              aria-label="Search foods"
              placeholder="Search foods"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          )}
          {error && (
            <p role="alert" className="text-sm text-red-500">
              {error}
            </p>
          )}
          {shown.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {foods.length === 0
                ? 'No foods yet. Add the ones you eat often, then log them by typing e.g. "76g rice".'
                : 'No foods match your search.'}
            </p>
          ) : (
            <ul aria-label="My foods" className="divide-y divide-border/50">
              {shown.map((food) => (
                <li key={food.id} className="flex items-center gap-2 py-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="min-w-0 text-sm font-medium wrap-anywhere">
                        {food.name}
                      </span>
                      <FoodBasisBadge per100g={food.per100g} />
                    </div>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {food.calories} kcal · P: {food.protein}g · C: {food.carbs}g · F:{' '}
                      {food.fat}g · Sat: {food.saturatedFat}g
                    </p>
                  </div>
                  <div className="flex shrink-0">
                    <IconButton
                      label={`Pin ${food.name}`}
                      pressed={food.isPinned}
                      onClick={() => void togglePin(food)}
                    >
                      <Pin className={cn('size-4', food.isPinned && 'fill-primary text-primary')} />
                    </IconButton>
                    <IconButton label={`Edit ${food.name}`} onClick={() => setEditing(food)}>
                      <Pencil className="size-4" />
                    </IconButton>
                    <IconButton label={`Delete ${food.name}`} onClick={() => void remove(food)}>
                      <Trash2 className="size-4" />
                    </IconButton>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <Dialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        label={editing === 'new' ? 'Add food' : 'Edit food'}
      >
        {editing && (
          <SavedFoodForm
            food={editing === 'new' ? null : editing}
            aiEnabled={aiEnabled}
            onSaved={(food) => {
              store(food);
              setEditing(null);
            }}
          />
        )}
      </Dialog>
    </>
  );
}

function IconButton({
  label,
  pressed,
  onClick,
  children,
}: {
  label: string;
  pressed?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      onClick={onClick}
      className="rounded-lg p-2 text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
    >
      {children}
    </button>
  );
}

function SavedFoodForm({
  food,
  aiEnabled,
  onSaved,
}: {
  /** The food to edit, or null for a new one. */
  food: SavedFood | null;
  aiEnabled: boolean;
  onSaved: (food: SavedFood) => void;
}) {
  const [name, setName] = useState(food?.name ?? '');
  const [basis, setBasis] = useState<Basis>(food && !food.per100g ? 'serve' : 'per100g');
  const [values, setValues] = useState(food ? toValues(food) : EMPTY_VALUES);
  const [fatError, setFatError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const ai = useFoodEstimate();

  const per100g = basis === 'per100g';
  // The weight is typed when logging, so it isn't part of the food's name.
  const foodName = per100g ? parseFoodText(name).name : name.trim();

  function changeBasis(next: Basis) {
    setBasis(next);
    // An estimate is only right for the amount it was made for.
    if (ai.assumptions !== null) setValues(EMPTY_VALUES);
    ai.reset();
  }

  async function estimateWithAi() {
    const estimate = await ai.estimate(per100g ? `100g ${foodName}` : foodName);
    if (estimate) setValues(toValues(estimate));
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nutrition = toNutrition(values);
    const fatIsValid = nutrition.saturatedFat <= nutrition.fat;
    setFatError(fatIsValid ? null : SATURATED_FAT_ERROR);
    setSaveError(foodName ? null : 'Enter a name for this food.');
    if (!fatIsValid || !foodName) return;

    setSaving(true);
    const result = await saveFood(
      {...nutrition, name: foodName, per100g, isPinned: food?.isPinned ?? false},
      food?.id,
    );
    setSaving(false);
    if ('food' in result) onSaved(result.food);
    else setSaveError(result.error);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 p-6">
      <h2 className="pr-8 text-lg font-semibold">{food ? 'Edit food' : 'Add food'}</h2>
      <div className="flex flex-col space-y-2">
        <Label htmlFor="name">Food name</Label>
        <div className="flex gap-2">
          <Input
            id="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={per100g ? 'e.g. Cooked rice' : 'e.g. Protein shake'}
            autoComplete="off"
            className="min-w-0 flex-1"
            required
          />
          {aiEnabled && (
            <EstimateButton
              state={ai}
              disabled={!foodName}
              onClick={() => void estimateWithAi()}
            />
          )}
        </div>
        <EstimateNote state={ai} />
      </div>
      <div className="space-y-2">
        <Toggler
          name="basis"
          label="Nutrition is"
          options={BASES}
          value={basis}
          onChange={changeBasis}
        />
        <p className="text-xs text-muted-foreground">
          {per100g
            ? 'Copy the per 100 g values from the label. When you log it, type the grams.'
            : 'The values for one serve, e.g. a shake or 1 bread. When you log it, type how many, like "2 bread".'}
        </p>
      </div>
      <NutritionFields values={values} onChange={setValues} error={fatError} />
      {saveError && (
        <p role="alert" className="text-sm text-red-500">
          {saveError}
        </p>
      )}
      <Button type="submit" disabled={saving} className="w-full">
        {saving ? 'Saving...' : 'Save food'}
      </Button>
    </form>
  );
}
