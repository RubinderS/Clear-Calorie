import assert from 'node:assert/strict';
import {test} from 'node:test';
import {toSavedFood} from './saved-food';

const rice = {
  name: 'Cooked rice', per100g: true, calories: 130, protein: 2.7, carbs: 28, fat: 0.3, saturatedFat: 0.1,
};

test("an assistant's food becomes a saved one", () => {
  assert.deepEqual(toSavedFood(rice), {food: {...rice, isPinned: false}, note: undefined});
});

test('an amount is not part of a per-100 g name, but stays for a serve', () => {
  const named = (name: string, per100g: boolean) => {
    const result = toSavedFood({...rice, name, per100g});
    return 'food' in result ? result.food.name : result.error;
  };
  assert.equal(named('100g cooked rice', true), 'cooked rice');
  assert.equal(named('Protein bar 60g', false), 'Protein bar 60g');
  assert.match(named('100g', true), /name must/);
});

test('kilojoules are converted, and left out numbers are pointed out', () => {
  const result = toSavedFood({name: 'Oats', per100g: true, kilojoules: 1590, protein: 13});
  assert.ok('food' in result);
  assert.equal(result.food.calories, 380);
  assert.equal(result.note, 'Not given, so saved as 0: carbs, fat, saturated fat.');
});

test('impossible numbers are refused', () => {
  const error = (food: Parameters<typeof toSavedFood>[0]) => {
    const result = toSavedFood(food);
    return 'error' in result ? result.error : null;
  };
  assert.match(error({name: 'Oats', per100g: true})!, /required/);
  assert.match(error({...rice, calories: 1590})!, /kJ/);
  assert.match(error({...rice, protein: 60, carbs: 60})!, /more than 100 g/);
  assert.match(error({...rice, saturatedFat: 5})!, /Saturated fat/);
  // A whole serve can weigh more than 100 g.
  assert.equal(error({...rice, per100g: false, calories: 1590, carbs: 160}), null);
});
