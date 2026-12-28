import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  describeAmounts,
  matchFoodName,
  matchServe,
  nutritionOf,
  parseCount,
  parseFoodText,
  splitMeal,
} from './food-amount';

const rice = {name: 'Rice', per100g: true, calories: 130, protein: 2.7, carbs: 28, fat: 0.3, saturatedFat: 0.1};
const daal = {name: 'Daal', per100g: true, calories: 90, protein: 5.5, carbs: 13, fat: 1.2, saturatedFat: 0.2};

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
    return {foods: amounts.map((item) => [item.food.name, 'grams' in item && item.grams]), ...others};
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

const serve = (name: string, calories: number) => ({
  name, per100g: false, calories, protein: 4, carbs: 15, fat: 1, saturatedFat: 0.2,
});

test('a count is split from the food name, but a weight is not a count', () => {
  for (const text of ['2 bread', '2x bread', '2 x bread', '2 × bread', 'two bread', ' Two  bread ']) {
    assert.deepEqual(parseCount(text), {name: 'bread', count: 2}, text);
  }
  assert.deepEqual(parseCount('half avocado'), {name: 'avocado', count: 0.5});
  for (const text of ['bread', '2', '50g bread', '50 g bread', '7up', '2% milk', '0 bread', 'tender beef']) {
    assert.deepEqual(parseCount(text), {name: text, count: null}, text);
  }
});

test('plurals match their singular', () => {
  for (const [one, many] of [
    ['egg', 'eggs'], ['slice', 'slices'], ['berry', 'berries'], ['cookie', 'cookies'],
    ['pie', 'pies'], ['sandwich', 'sandwiches'], ['potato', 'potatoes'],
  ]) {
    assert.equal(matchFoodName(many, one), 'exact', many);
    assert.equal(matchFoodName(one, many), 'exact', one);
  }
});

test('serves are counted against the amount in the saved name', () => {
  const read = (typed: string, name: string) => {
    const found = matchServe(typed, name);
    return found && [found.match, found.serves, found.text];
  };
  assert.deepEqual(read('2 bread', '1 bread'), ['exact', 2, '2 bread']);
  assert.deepEqual(read('two breads', 'Bread'), ['exact', 2, '2 Bread']);
  assert.deepEqual(read('2 brea', '1 bread'), ['partial', 2, '2 bread']);
  assert.deepEqual(read('3 eggs', '2 eggs'), ['exact', 1.5, '3 eggs']);
  assert.deepEqual(read('2 eggs', '2 eggs'), ['exact', 1, '2 eggs']);
  assert.deepEqual(read('500 ml milk', '250 ml milk'), ['exact', 2, '500 ml milk']);
  assert.deepEqual(read('2 7 grain bread', '7 grain bread'), ['exact', 2, '2 × 7 grain bread']);
  assert.deepEqual(read('bread', '1 bread'), ['partial', 1, '1 bread']);
  // Never a guess at what the number counts.
  assert.equal(read('2 milk', '250 ml milk'), null);
  assert.equal(read('2 eg', '12 eggs'), null);
  assert.deepEqual(read('7 grain', '7 grain bread'), ['partial', 1, '7 grain bread']);
  assert.equal(read('250 ml milk', 'Milk'), null);
  assert.equal(read('50g bread', '1 bread'), null);
});

test('a typed meal can mix weights and serves', () => {
  const foods = [rice, serve('1 bread', 80), serve('Protein shake', 160), serve('7 grain bread', 100)];
  const read = (text: string) => {
    const {amounts, rest} = splitMeal(text, foods);
    return [describeAmounts(amounts), nutritionOf(amounts).calories, rest];
  };
  assert.deepEqual(read('2 bread'), ['2 bread', 160, '']);
  assert.deepEqual(read('3 breads'), ['3 bread', 240, '']);
  assert.deepEqual(read('1 bread'), ['1 bread', 80, '']);
  assert.deepEqual(read('50g Rice, two bread, protein shake'), ['50g Rice, 2 bread, Protein shake', 385, '']);
  assert.deepEqual(read('2 × 7 grain bread'), ['2 × 7 grain bread', 200, '']);
  assert.deepEqual(read('2 bread, 3 foo'), ['2 bread', 160, '3 foo']);
  for (const text of ['50g bread', '2 Rice', '0 bread']) assert.deepEqual(read(text), ['', 0, text]);
});
