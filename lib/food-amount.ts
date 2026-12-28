import {Decimal, roundNumber, sumNumbers} from '@/lib/decimal';

export const NUTRIENTS = ['calories', 'protein', 'carbs', 'fat', 'saturatedFat'] as const;

export type Nutrition = Record<(typeof NUTRIENTS)[number], number>;

/** A saved food's name, and whether it is logged by weight rather than by serve. */
type LoggableFood = {name: string; per100g: boolean | null};

/**
 * A food and how much of it was eaten: grams when its nutrition is per 100 g,
 * otherwise serves, with the amount as written in the log ("2 Bread").
 */
export type FoodAmount<F = Nutrition & {name: string}> =
  | {food: F; grams: number}
  | {food: F; serves: number; text: string};

const AMOUNT = String.raw`(\d+(?:\.\d+)?)\s*(kg|kilos?|kilograms?|g|gms?|gr|grams?)`;
/** "25g rice", "25 grams of rice" */
const LEADING = new RegExp(String.raw`^~?${AMOUNT}\b\.?\s*(?:of\b\s*)?(.*)$`, 'i');
/** "rice 25g", "rice (25 g)" */
const TRAILING = new RegExp(String.raw`^(.*?\S)[\s,]+\(?~?${AMOUNT}\)?$`, 'i');

const COUNT_WORDS: Record<string, number> = {
  half: 0.5, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
};
/** "2 bread", "2x bread", "two bread" */
const COUNT = new RegExp(
  String.raw`^(\d+(?:\.\d+)?|${Object.keys(COUNT_WORDS).join('|')})(?:\s*×\s*|\s*x\s+|\s+)(.+)$`,
  'i',
);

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

/** Splits typed text into the food's name and how many of it, if a number was given. */
export function parseCount(text: string): {name: string; count: number | null} {
  const trimmed = text.trim();
  const match = LEADING.test(trimmed) ? null : trimmed.match(COUNT);
  const count = match && (COUNT_WORDS[match[1].toLowerCase()] ?? Number(match[1]));
  return match && count ? {name: match[2].trim(), count} : {name: trimmed, count: null};
}

const words = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** The same for a word and its plural; only for comparing, not a real word. */
function stem(word: string) {
  if (word.length < 3) return word;
  return word
    .replace(/(?:ies|ie|y)$/, 'i')
    .replace(/(ss|x|z|o|[cs]h)es$/, '$1')
    .replace(/([^s])s$/, '$1');
}

const sameWord = (a: string, b: string) => stem(a) === stem(b);

/**
 * How well a food's name fits the typed one, or null if it doesn't:
 * 'exact', 'partial' ("ric" for "Cooked rice"), or 'loose' when the typed name
 * says more than the food's ("cooked rice" for "Rice"). Plurals count as the same.
 */
export function matchFoodName(
  typed: string,
  foodName: string,
): 'exact' | 'partial' | 'loose' | null {
  const typedWords = words(typed);
  const foodWords = words(foodName);
  if (typedWords.length === 0 || foodWords.length === 0) return null;
  if (typedWords.map(stem).join(' ') === foodWords.map(stem).join(' ')) return 'exact';
  if (typedWords.every((word) => foodWords.some((other) => other.includes(word) || sameWord(word, other)))) {
    return 'partial';
  }
  return foodWords.every((word) => typedWords.some((other) => sameWord(word, other))) ? 'loose' : null;
}

type ServeAmount = {serves: number; text: string};

const countServes = (count: number, perServe: number | null) =>
  new Decimal(count).div(perServe ?? 1).toNumber();

/**
 * How well a per-serve food fits the typed text, and how much of it that is:
 * "2 bread" is two serves of "Bread" or "1 bread", and one of "2 bread".
 */
export function matchServe(
  typed: string,
  foodName: string,
): (ServeAmount & {match: 'exact' | 'partial'}) | null {
  const {count, name} = parseCount(typed);
  if (count !== null) {
    const own = parseCount(foodName);
    const match = matchFoodName(name, own.name);
    // "2 milk" isn't 2 of the 250 in "250 ml milk", so those must fit exactly.
    if (match === 'exact' || (match === 'partial' && (own.count ?? 1) === 1)) {
      return {match, serves: countServes(count, own.count), text: `${count} ${own.name}`};
    }
    // "2 7 grain bread": the food's own number was typed as part of its name.
    const whole = matchFoodName(name, foodName);
    if (own.count !== null && parseCount(name).count === own.count && whole && whole !== 'loose') {
      return {match: whole, serves: count, text: `${count} × ${foodName}`};
    }
  }
  const match = matchFoodName(typed, foodName);
  if (match === 'exact') return {match, serves: 1, text: foodName};
  // A typed number has to be the food's own: not the 2 in "12 eggs" or "250 ml".
  const at = foodName.toLowerCase().indexOf(typed.trim().toLowerCase());
  const fits =
    count === null ? match === 'partial' || at >= 0 : at === 0 || (at > 0 && !/[\d.]/.test(foodName[at - 1]));
  return fits ? {match: 'partial', serves: 1, text: foodName} : null;
}

/** The text after a food's name, if it starts with that name and then ends or has a comma. */
function takeName(text: string, name: string): {rest: string; literal: boolean} | null {
  // Names can contain commas themselves.
  const parts = text.split(',');
  const length = name.split(',').length;
  const head = parts.slice(0, length).join(',').trim();
  const literal = head.toLowerCase() === name.trim().toLowerCase();
  if (!literal && matchFoodName(head, name) !== 'exact') return null;
  return {rest: parts.slice(length).join(',').trim(), literal};
}

/** Every way the text can start with an amount of the food. */
function readAmounts<F extends LoggableFood>(text: string, food: F) {
  const found: {amount: FoodAmount<F>; name: string; rest: string; literal: boolean}[] = [];
  function read(from: string, name: string, amount: FoodAmount<F>) {
    const taken = takeName(from, name);
    if (taken) found.push({amount, name, ...taken});
  }

  if (food.per100g) {
    const weight = text.match(LEADING);
    if (weight) read(weight[3], food.name, {food, grams: toGrams(weight[1], weight[2])});
    return found;
  }
  read(text, food.name, {food, serves: 1, text: food.name});
  const {count, name} = parseCount(text);
  if (count !== null) {
    const own = parseCount(food.name);
    read(name, own.name, {
      food,
      serves: countServes(count, own.count),
      text: `${count} ${own.name}`,
    });
    if (own.count !== null) {
      read(name, food.name, {food, serves: count, text: `${count} × ${food.name}`});
    }
  }
  return found;
}

/**
 * Reads "50g Rice, 2 Bread" as amounts of the foods with those names, stopping
 * at the first part that isn't one; `rest` is the text from there. `open` when
 * it ends in a comma, so another food is coming.
 */
export function splitMeal<F extends LoggableFood>(
  text: string,
  foods: readonly F[],
): {amounts: FoodAmount<F>[]; rest: string; open: boolean} {
  const amounts: FoodAmount<F>[] = [];
  let rest = text.trim();
  while (rest) {
    // The name as saved wins over e.g. its plural, then the longest one.
    const [best] = foods
      .flatMap((food) => readAmounts(rest, food))
      .sort((a, b) => Number(b.literal) - Number(a.literal) || b.name.length - a.name.length);
    if (!best) break;
    amounts.push(best.amount);
    rest = best.rest;
  }
  return {amounts, rest, open: amounts.length > 0 && !rest && /,\s*$/.test(text)};
}

/** Total nutrition of the amounts, rounded once at the end to one decimal. */
export function nutritionOf(items: readonly FoodAmount[]): Nutrition {
  return Object.fromEntries(
    NUTRIENTS.map((key) => [
      key,
      roundNumber(
        sumNumbers(
          items.map((item) =>
            'grams' in item
              ? new Decimal(item.food[key]).times(item.grams).div(100)
              : new Decimal(item.food[key]).times(item.serves),
          ),
        ),
        1,
      ),
    ]),
  ) as Nutrition;
}

/** The log entry's name, e.g. "50g Rice, 2 Bread". */
export function describeAmounts(items: readonly FoodAmount[]) {
  return items
    .map((item) => ('grams' in item ? `${item.grams}g ${item.food.name}` : item.text))
    .join(', ');
}
