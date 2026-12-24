import {nutritionOf, matchFoodName, type FoodAmount, type Nutrition} from '@/lib/food-amount';

/** A food on the Foods page, as much of it as logging needs. */
export type MealFood = Nutrition & {name: string; per100g: boolean | null};

/** One saved food in a meal: grams of a per-100 g food, or serves of a per-serve one. */
export type MealItem = {name: string; grams?: number; serves?: number};

/**
 * A meal made of saved foods as one log entry, calculated from the user's own
 * numbers, or what is wrong with it for the assistant to fix.
 */
export function mealFromSavedFoods(
  items: readonly MealItem[],
  foods: readonly MealFood[],
): {meal: Nutrition & {name: string}} | {error: string} {
  const amounts: FoodAmount[] = [];
  const names: string[] = [];
  for (const {name, grams, serves} of items) {
    const key = name.trim().toLowerCase();
    // Only the same name: a near match could log a different food.
    const food = foods.find((item) => item.name.toLowerCase() === key);
    if (!food) {
      const close = foods.filter((item) => matchFoodName(name, item.name)).slice(0, 5);
      const hint = close.length
        ? `Did they mean ${close.map((item) => `"${item.name}"`).join(', ')}?`
        : 'Call get_saved_foods for the names, or log it with your own numbers instead.';
      return {error: `"${name}" is not on their Foods page. ${hint}`};
    }
    if (food.per100g) {
      if (grams === undefined || serves !== undefined) {
        return {error: `"${food.name}" is saved per 100 g, so give grams, not serves. Ask the user for the weight if they didn't say.`};
      }
      amounts.push({food, grams});
      names.push(`${grams}g ${food.name}`);
    } else {
      if (grams !== undefined) {
        return {error: `"${food.name}" is saved per serve, so give serves, not grams.`};
      }
      const count = serves ?? 1;
      // A serve's numbers are for the whole of it, as 100 g's are for 100 g.
      amounts.push({food, grams: count * 100});
      names.push(count === 1 ? food.name : `${count} × ${food.name}`);
    }
  }
  return {meal: {name: names.join(', '), ...nutritionOf(amounts)}};
}
