// A food on the Foods page, as its API takes it and as an AI assistant (the
// coach or an MCP client) passes one in. No database here, so the chat's
// cards can use it too; see lib/data/saved-items.ts for that.
import {z} from 'zod';
import {roundNumber, sumNumbers} from '@/lib/decimal';
import {parseFoodText} from '@/lib/food-amount';

const amount = z.number().finite().min(0);

export const savedFoodSchema = z
  .object({
    name: z.string().min(1),
    calories: amount,
    protein: amount.default(0),
    carbs: amount.default(0),
    fat: amount.default(0),
    saturatedFat: amount.default(0),
    per100g: z.boolean().default(false),
    isPinned: z.boolean().default(false),
  })
  .refine((food) => food.saturatedFat <= food.fat, {
    message: 'Saturated fat cannot exceed total fat',
    path: ['saturatedFat'],
  });

export type SavedFoodInput = z.infer<typeof savedFoodSchema>;

/** The user already has a food with this name, ignoring case. */
export class FoodExistsError extends Error {
  constructor(name: string) {
    super(`There is already a food called "${name}".`);
  }
}

/** A new food as an AI assistant gives it. */
export const newFoodSchema = z.object({
  name: z.string().trim().min(1).max(100),
  per100g: z.boolean(),
  calories: amount.optional(),
  kilojoules: amount.optional(),
  protein: amount.optional(),
  carbs: amount.optional(),
  fat: amount.optional(),
  saturatedFat: amount.optional(),
});

export type NewFood = z.infer<typeof newFoodSchema>;

/** newFoodSchema as a tool's JSON Schema properties. */
export const NEW_FOOD_PROPERTIES = {
  name: {
    type: 'string',
    description: 'Short food name without an amount, e.g. "Cooked rice"; include the brand or cooking method when it matters',
  },
  per100g: {
    type: 'boolean',
    description: 'true when the numbers are per 100 g, so the user logs it by weight (best for anything weighed, and for label values); false when they are for one serve, e.g. a shake or a pack',
  },
  calories: {type: 'number', description: 'kcal, per 100 g or per serve'},
  kilojoules: {type: 'number', description: 'Energy in kJ, when that is what the label or user gave; the app converts it. Pass this or calories, not both'},
  protein: {type: 'number', description: 'Grams'},
  carbs: {type: 'number', description: 'Grams'},
  fat: {type: 'number', description: 'Total fat in grams'},
  saturatedFat: {type: 'number', description: 'Grams, part of fat'},
} as const;

const MACROS = [
  ['protein', 'protein'],
  ['carbs', 'carbs'],
  ['fat', 'fat'],
  ['saturatedFat', 'saturated fat'],
] as const;

const KJ_PER_KCAL = 4.184;
/** Pure fat, the most energy 100 g of food can have, with room for rounding. */
const MAX_KCAL_PER_100G = 910;

export const hasEnergy = ({calories, kilojoules}: NewFood) =>
  calories !== undefined || kilojoules !== undefined;

/**
 * An assistant's food as it would be saved, with a note on numbers that were
 * left out, or what is wrong with it for the assistant to fix.
 */
export function toSavedFood(
  food: NewFood,
): {food: SavedFoodInput; note?: string} | {error: string} {
  // The weight is typed when logging, so it isn't part of the food's name.
  const name = food.per100g ? parseFoodText(food.name).name : food.name;
  if (!name) return {error: 'name must name the food, not only an amount.'};
  const calories =
    food.calories ??
    (food.kilojoules === undefined ? undefined : roundNumber(food.kilojoules / KJ_PER_KCAL, 1));
  if (calories === undefined) return {error: 'calories or kilojoules is required.'};

  const parsed = savedFoodSchema.safeParse({...food, name, calories});
  if (!parsed.success) return {error: `${parsed.error.issues[0].message}.`};
  const saved = parsed.data;
  if (saved.per100g) {
    if (saved.calories > MAX_KCAL_PER_100G) {
      return {error: 'No food has that many calories per 100 g. Check whether the number is in kJ (pass kilojoules) or for a whole serve or pack.'};
    }
    if (sumNumbers([saved.protein, saved.carbs, saved.fat]) > 101) {
      return {error: 'Protein, carbs and fat add up to more than 100 g per 100 g. Check whether they are for a whole serve or pack.'};
    }
  }
  const missing = MACROS.filter(([key]) => food[key] === undefined).map(([, label]) => label);
  return {
    food: saved,
    note: missing.length ? `Not given, so saved as 0: ${missing.join(', ')}.` : undefined,
  };
}
