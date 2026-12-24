import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mealFromSavedFoods, type MealFood} from './meal';

const food = (name: string, calories: number, per100g: boolean | null): MealFood => ({
  name,
  calories,
  protein: 2.7,
  carbs: 28,
  fat: 0.3,
  saturatedFat: 0.1,
  per100g,
});
const FOODS = [
  food('Cooked rice', 130, true),
  food('Daal', 95, true),
  food('Protein shake', 160, false),
  food('Old entry', 67, null),
];

const errorOf = (result: ReturnType<typeof mealFromSavedFoods>) =>
  'error' in result ? result.error : assert.fail('expected an error');

test('calculates a weighed food exactly, whatever the case of its name', () => {
  const result = mealFromSavedFoods([{name: 'cooked RICE', grams: 76}], FOODS);
  assert.deepEqual(result, {
    meal: {name: '76g Cooked rice', calories: 98.8, protein: 2.1, carbs: 21.3, fat: 0.2, saturatedFat: 0.1},
  });
});

test('adds up weighed foods and serves as one entry', () => {
  const result = mealFromSavedFoods(
    [{name: 'Cooked rice', grams: 50}, {name: 'Daal', grams: 150}, {name: 'Protein shake', serves: 2}, {name: 'Old entry'}],
    FOODS,
  );
  assert.ok('meal' in result);
  assert.equal(result.meal.name, '50g Cooked rice, 150g Daal, 2 × Protein shake, Old entry');
  assert.equal(result.meal.calories, 65 + 142.5 + 320 + 67);
});

test('asks for the amount the food is saved in', () => {
  assert.match(errorOf(mealFromSavedFoods([{name: 'Daal'}], FOODS)), /give grams/);
  assert.match(errorOf(mealFromSavedFoods([{name: 'Daal', serves: 1}], FOODS)), /give grams/);
  assert.match(errorOf(mealFromSavedFoods([{name: 'Protein shake', grams: 30}], FOODS)), /give serves/);
});

test('never guesses a food, but suggests close ones', () => {
  assert.match(errorOf(mealFromSavedFoods([{name: 'rice', grams: 76}], FOODS)), /Did they mean "Cooked rice"\?/);
  assert.match(errorOf(mealFromSavedFoods([{name: 'Pizza', grams: 76}], FOODS)), /get_saved_foods/);
});
