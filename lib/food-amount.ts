import {Decimal, roundNumber, sumNumbers} from '@/lib/decimal';

export const NUTRIENTS = ['calories', 'protein', 'carbs', 'fat', 'saturatedFat'] as const;

export type Nutrition = Record<(typeof NUTRIENTS)[number], number>;

/** A food with its nutrition per 100 g, and how much of it was eaten. */
export type FoodAmount = {food: Nutrition & {name: string}; grams: number};

const AMOUNT = String.raw`(\d+(?:\.\d+)?)\s*(kg|kilos?|kilograms?|g|gms?|gr|grams?)`;
/** "25g rice", "25 grams of rice" */
const LEADING = new RegExp(String.raw`^~?${AMOUNT}\b\.?\s*(?:of\b\s*)?(.*)$`, 'i');
/** "rice 25g", "rice (25 g)" */
const TRAILING = new RegExp(String.raw`^(.*?\S)[\s,]+\(?~?${AMOUNT}\)?$`, 'i');

const toGrams = (amount: string, unit: string) =>
  new Decimal(amount).times(/^k/i.test(unit) ? 1000 : 1).toNumber();

/** Splits typed text into the food's name and its weight, if one was given. */
export function parseFoodText(text: string): {name: string; grams: number | null} {
  const trimmed = text.trim();
  const leading = trimmed.match(LEADING);
  if (leading) {
    return {name: leading[3].trim(), grams: toGrams(leading[1], leading[2])};
  }
  const trailing = trimmed.match(TRAILING);
  if (trailing) {
    return {name: trailing[1], grams: toGrams(trailing[2], trailing[3])};
  }
  return {name: trimmed, grams: null};
}

const words = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/**
 * How well a food's name fits the typed one, or null if it doesn't:
 * 'exact', 'partial' ("ric" for "Cooked rice"), or 'loose' when the typed name
 * says more than the food's ("cooked rice" for "Rice").
 */
export function matchFoodName(
  typed: string,
  foodName: string,
): 'exact' | 'partial' | 'loose' | null {
  const typedWords = words(typed);
  const foodWords = words(foodName);
  if (typedWords.length === 0 || foodWords.length === 0) return null;
  if (typedWords.join(' ') === foodWords.join(' ')) return 'exact';
  if (typedWords.every((word) => foodWords.some((other) => other.includes(word)))) {
    return 'partial';
  }
  return foodWords.every((word) => typedWords.includes(word)) ? 'loose' : null;
}

/**
 * Reads "50g Rice, 150g Daal" as amounts of the foods with exactly those names,
 * stopping at the first part that isn't one; `rest` is the text from there.
 * `open` when it ends in a comma, so another food is coming.
 */
export function splitMeal<F extends {name: string}>(
  text: string,
  foods: readonly F[],
): {amounts: {food: F; grams: number}[]; rest: string; open: boolean} {
  const amounts: {food: F; grams: number}[] = [];
  let rest = text.trim();
  for (;;) {
    const match = rest.match(LEADING);
    if (!match) break;
    const after = match[3];
    // Names can contain commas themselves, so the longest one that fits wins.
    const food = foods
      .filter(
        ({name}) =>
          after.slice(0, name.length).toLowerCase() === name.toLowerCase() &&
          /^\s*(,|$)/.test(after.slice(name.length)),
      )
      .sort((a, b) => b.name.length - a.name.length)[0];
    if (!food) break;
    amounts.push({food, grams: toGrams(match[1], match[2])});
    rest = after.slice(food.name.length).replace(/^\s*,?\s*/, '');
  }
  return {amounts, rest, open: amounts.length > 0 && !rest && /,\s*$/.test(text)};
}

/** Total nutrition of the amounts, rounded once at the end to one decimal. */
export function nutritionOf(items: readonly FoodAmount[]): Nutrition {
  return Object.fromEntries(
    NUTRIENTS.map((key) => [
      key,
      roundNumber(
        sumNumbers(items.map(({food, grams}) => new Decimal(food[key]).times(grams).div(100))),
        1,
      ),
    ]),
  ) as Nutrition;
}

/** The log entry's name, e.g. "50g Rice, 150g Daal". */
export function describeAmounts(items: readonly FoodAmount[]) {
  return items.map(({food, grams}) => `${grams}g ${food.name}`).join(', ');
}
