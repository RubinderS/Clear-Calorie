import assert from 'node:assert/strict';
import {test} from 'node:test';
import {describeAmounts, matchFoodName, nutritionOf, parseFoodText, splitMeal} from './food-amount';

const rice = {name: 'Rice', calories: 130, protein: 2.7, carbs: 28, fat: 0.3, saturatedFat: 0.1};
const daal = {name: 'Daal', calories: 90, protein: 5.5, carbs: 13, fat: 1.2, saturatedFat: 0.2};

test('the weight is split from the food name', () => {
  for (const text of [
    '25g rice',
    '25 g rice',
    '25 grams of rice',
    '25 Grams rice',
    '25gm rice',
    '0.025 kg rice',
    ' rice 25g ',
    'rice (25 g)',
    'rice (~25g)',
    'rice, 25 grams',
  ]) {
    assert.deepEqual(parseFoodText(text), {name: 'rice', grams: 25}, text);
  }
  assert.deepEqual(parseFoodText('12.5g butter'), {name: 'butter', grams: 12.5});
  assert.deepEqual(parseFoodText('25g'), {name: '', grams: 25});
});

test('text without a weight is all name', () => {
  for (const text of ['rice', '2 eggs', '100 green beans', '5 grapes', '7up', '']) {
    assert.deepEqual(parseFoodText(text), {name: text, grams: null}, text);
  }
  assert.deepEqual(parseFoodText('10g office cake'), {name: 'office cake', grams: 10});
});

test('names match ignoring case, word order and extra words', () => {
  assert.equal(matchFoodName('RICE', 'Rice'), 'exact');
  assert.equal(matchFoodName('ric', 'Cooked rice'), 'partial');
  assert.equal(matchFoodName('rice cooked', 'Cooked white rice'), 'partial');
  assert.equal(matchFoodName('cooked rice', 'Rice'), 'loose');
  assert.equal(matchFoodName('licorice', 'Rice'), null);
  assert.equal(matchFoodName('daal', 'Rice'), null);
  assert.equal(matchFoodName('', 'Rice'), null);
});

test('nutrition scales with the grams and is always the same', () => {
  assert.deepEqual(nutritionOf([{food: rice, grams: 100}]), {
    calories: 130, protein: 2.7, carbs: 28, fat: 0.3, saturatedFat: 0.1,
  });
  assert.equal(nutritionOf([{food: rice, grams: 76}]).calories, 98.8);
  assert.equal(nutritionOf([{food: rice, grams: 74}]).calories, 96.2);
});

test('a meal is summed before rounding', () => {
  const meal = [{food: rice, grams: 50}, {food: daal, grams: 150}];
  // Fat: 0.15 + 1.8 = 1.95; saturated: 0.05 + 0.3 = 0.35.
  assert.deepEqual(nutritionOf(meal), {
    calories: 200, protein: 9.6, carbs: 33.5, fat: 2, saturatedFat: 0.4,
  });
  assert.equal(describeAmounts(meal), '50g Rice, 150g Daal');
  assert.equal(nutritionOf([]).calories, 0);
});

test('a typed meal is read back as amounts of saved foods', () => {
  const plain = {...daal, name: 'Daal, no oil'};
  const foods = [rice, daal, plain];
  const read = (text: string) => {
    const {amounts, ...others} = splitMeal(text, foods);
    return {foods: amounts.map(({food, grams}) => [food.name, grams]), ...others};
  };
  assert.deepEqual(read('50g Rice, 150 grams of daal'), {
    foods: [['Rice', 50], ['Daal', 150]], rest: '', open: false,
  });
  assert.deepEqual(read('150g Daal, no oil'), {
    foods: [['Daal, no oil', 150]], rest: '', open: false,
  });
  assert.deepEqual(read('50g Rice, '), {foods: [['Rice', 50]], rest: '', open: true});
  assert.deepEqual(read('50g Rice, 40g pan'), {foods: [['Rice', 50]], rest: '40g pan', open: false});
  for (const text of ['Rice', 'g Rice', '50g Rice cakes', '50g ric']) {
    assert.deepEqual(read(text), {foods: [], rest: text, open: false}, text);
  }
  assert.deepEqual(read(''), {foods: [], rest: '', open: false});
});
