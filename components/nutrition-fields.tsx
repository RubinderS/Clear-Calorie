import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {NUTRIENTS, type Nutrition} from '@/lib/food-amount';

/** A food's numbers as typed. */
export type NutritionValues = Record<keyof Nutrition, string>;

export const SATURATED_FAT_ERROR = 'Saturated fat cannot exceed total fat.';

function mapNutrients<V>(value: (key: keyof Nutrition) => V) {
  return Object.fromEntries(NUTRIENTS.map((key) => [key, value(key)])) as Record<
    keyof Nutrition,
    V
  >;
}

export const EMPTY_VALUES: NutritionValues = mapNutrients(() => '');

export const toValues = (nutrition: Nutrition): NutritionValues =>
  mapNutrients((key) => String(nutrition[key]));

/** The typed numbers, with 0 for any left empty. */
export const toNutrition = (values: NutritionValues): Nutrition =>
  mapNutrients((key) => Number(values[key]));

type NutritionFieldsProps = {
  values: NutritionValues;
  onChange: (values: NutritionValues) => void;
  /** Shown under the fields, about the saturated fat. */
  error: string | null;
};

/** Calories, protein, carbs, fat and the saturated part of it. */
export function NutritionFields({values, onChange, error}: NutritionFieldsProps) {
  const field = (key: keyof Nutrition) => ({
    id: key,
    name: key,
    type: 'number',
    min: 0,
    step: 'any',
    value: values[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
      onChange({...values, [key]: event.target.value}),
  });

  return (
    <>
      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col space-y-2">
          <Label htmlFor="calories">Calories</Label>
          <Input {...field('calories')} required />
        </div>
        <div className="flex flex-col space-y-2">
          <Label htmlFor="protein">Protein (g)</Label>
          <Input {...field('protein')} placeholder="0" />
        </div>
        <div className="flex flex-col space-y-2">
          <Label htmlFor="carbs">Carbs (g)</Label>
          <Input {...field('carbs')} placeholder="0" />
        </div>
        <div className="flex flex-col space-y-2">
          <Label htmlFor="fat">Fat (g)</Label>
          <Input {...field('fat')} placeholder="0" />
          <div className="flex flex-col space-y-2 pl-4 border-l-2 border-border/50">
            <Label htmlFor="saturatedFat" className="text-xs text-muted-foreground">
              of which saturated (g)
            </Label>
            <Input
              {...field('saturatedFat')}
              placeholder="0"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'saturatedFat-error' : undefined}
            />
          </div>
        </div>
      </div>
      {error && (
        <p id="saturatedFat-error" role="alert" className="text-sm text-red-500">
          {error}
        </p>
      )}
    </>
  );
}
