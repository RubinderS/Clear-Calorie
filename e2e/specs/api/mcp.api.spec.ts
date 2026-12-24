import type {APIRequestContext} from '@playwright/test';
import {test, expect} from '../../fixtures/test';
import {seedExerciseGoal, seedFood, seedSavedFood, seedWeight} from '../../fixtures/db';
import {daysAgoIn, noonDaysAgo} from '../../fixtures/dates';

async function createToken(
  api: APIRequestContext,
  name = 'Laptop',
  permissions: {canAddFoods?: boolean; canLogFood?: boolean; canEditPlan?: boolean} = {},
) {
  const response = await api.post('/api/api-tokens', {data: {name, ...permissions}});
  expect(response.status()).toBe(201);
  return (await response.json()) as {id: string; name: string; prefix: string; token: string};
}

function mcp(request: APIRequestContext, token: string | null, data: unknown) {
  return request.post('/api/mcp', {
    headers: {
      ...(token && {Authorization: `Bearer ${token}`}),
      Accept: 'application/json, text/event-stream',
    },
    data,
  });
}

async function callTool(
  request: APIRequestContext,
  token: string,
  name: string,
  args: Record<string, unknown> = {},
) {
  const response = await mcp(request, token, {
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: {name, arguments: args},
  });
  expect(response.status()).toBe(200);
  const body = await response.json();
  return {
    isError: body.result.isError as boolean,
    data: JSON.parse(body.result.content[0].text),
  };
}

test.describe('API tokens', () => {
  test('MCP-01 create stores only a hash; revoke deletes', async ({api, db, user}) => {
    const created = await createToken(api);
    expect(created.token).toMatch(/^cc_[A-Za-z0-9_-]{43}$/);
    expect(created.prefix).toBe(created.token.slice(0, 9));

    const [stored] = await db.apiToken.findMany({where: {userId: user.id}});
    expect(stored).toMatchObject({id: created.id, name: 'Laptop', prefix: created.prefix});
    expect(stored.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(stored)).not.toContain(created.token);

    expect((await api.delete(`/api/api-tokens?id=${created.id}`)).status()).toBe(204);
    expect(await db.apiToken.count({where: {userId: user.id}})).toBe(0);
    expect((await api.delete(`/api/api-tokens?id=${created.id}`)).status()).toBe(404);
  });

  test('MCP-02 validation and limits', async ({api, request}) => {
    expect((await api.post('/api/api-tokens', {data: {name: '  '}})).status()).toBe(400);
    expect((await api.post('/api/api-tokens', {data: {}})).status()).toBe(400);
    expect((await request.post('/api/api-tokens', {data: {name: 'x'}})).status()).toBe(401);

    for (let i = 0; i < 10; i++) await createToken(api, `Token ${i}`);
    const over = await api.post('/api/api-tokens', {data: {name: 'One too many'}});
    expect(over.status()).toBe(409);
  });

  test("MCP-03 a user can't revoke another user's token", async ({api, apiAs, makeUser, db}) => {
    const {id} = await createToken(api);
    const other = await apiAs(await makeUser());
    expect((await other.delete(`/api/api-tokens?id=${id}`)).status()).toBe(404);
    expect(await db.apiToken.count({where: {id}})).toBe(1);
  });
});

test.describe('MCP endpoint', () => {
  test('MCP-04 rejects missing, malformed, unknown and revoked tokens', async ({api, request}) => {
    const ping = {jsonrpc: '2.0', id: 1, method: 'ping'};
    const missing = await mcp(request, null, ping);
    expect(missing.status()).toBe(401);
    expect(missing.headers()['www-authenticate']).toContain('Bearer');
    expect((await mcp(request, 'not-a-token', ping)).status()).toBe(401);
    expect((await mcp(request, 'cc_unknown', ping)).status()).toBe(401);

    const {id, token} = await createToken(api);
    expect((await mcp(request, token, ping)).status()).toBe(200);
    await api.delete(`/api/api-tokens?id=${id}`);
    expect((await mcp(request, token, ping)).status()).toBe(401);
  });

  test('MCP-05 handshake: initialize, initialized, tools/list', async ({api, request, db}) => {
    const {id, token} = await createToken(api);

    const init = await mcp(request, token, {
      jsonrpc: '2.0',
      id: 0,
      method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: {name: 'e2e', version: '1'},
      },
    });
    expect(init.status()).toBe(200);
    const {result} = await init.json();
    expect(result).toMatchObject({
      protocolVersion: '2025-06-18',
      capabilities: {tools: {}},
      serverInfo: {name: 'clearcalorie'},
    });
    expect(result.instructions).toContain('nothing can be changed');

    const initialized = await mcp(request, token, {
      jsonrpc: '2.0',
      method: 'notifications/initialized',
    });
    expect(initialized.status()).toBe(202);

    const list = await mcp(request, token, {jsonrpc: '2.0', id: 1, method: 'tools/list'});
    const names = (await list.json()).result.tools.map((tool: {name: string}) => tool.name);
    expect(names).toContain('get_food_logs');
    expect(names).toContain('get_daily_totals');
    expect(names).toContain('get_saved_foods');
    expect(names).not.toContain('add_saved_food');
    expect(names.filter((name: string) => name.startsWith('propose_'))).toEqual([]);

    const [stored] = await db.apiToken.findMany({where: {id}});
    expect(stored.lastUsedAt).toBeTruthy();
  });

  test("MCP-06 tools read only the token owner's data", async ({
    api,
    request,
    db,
    user,
    makeUser,
  }) => {
    const other = await makeUser();
    await seedFood(db, user.id, {name: 'Mine oats', calories: 350, loggedAt: noonDaysAgo(1)});
    await seedFood(db, other.id, {name: 'Theirs pizza', calories: 900, loggedAt: noonDaysAgo(1)});
    await seedWeight(db, user.id, {weight: 81.2, loggedAt: noonDaysAgo(200)});
    const {token} = await createToken(api);

    const food = await callTool(request, token, 'get_food_logs');
    expect(food.isError).toBe(false);
    expect(food.data.entries).toEqual([
      expect.objectContaining({name: 'Mine oats', calories: 350, date: daysAgoIn(1)}),
    ]);

    // Longer than the coach's 90 days.
    const weight = await callTool(request, token, 'get_weight_history', {
      from: daysAgoIn(250),
    });
    expect(weight.data.note).toBeUndefined();
    expect(weight.data.entries).toEqual([{date: daysAgoIn(200), weight: 81.2}]);
  });

  test('MCP-07 errors: bad JSON, bad arguments, unknown tool', async ({api, request}) => {
    const {token} = await createToken(api);

    const badJson = await request.post('/api/mcp', {
      headers: {Authorization: `Bearer ${token}`, 'Content-Type': 'application/json'},
      // A Buffer, as Playwright JSON-encodes strings.
      data: Buffer.from('{not json'),
    });
    expect(badJson.status()).toBe(400);
    expect((await badJson.json()).error.code).toBe(-32700);

    const badArgs = await callTool(request, token, 'get_food_logs', {from: 'yesterday'});
    expect(badArgs.isError).toBe(true);
    expect(badArgs.data.error).toContain('Invalid "from" date');

    const unknown = await mcp(request, token, {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {name: 'propose_weight_log', arguments: {weight: 70}},
    });
    expect((await unknown.json()).error.code).toBe(-32602);
  });

  test('MCP-09 only a token allowed to can add foods', async ({api, request, db, user}) => {
    const food = {name: '100g cooked rice', per100g: true, calories: 130, protein: 2.7, carbs: 28, fat: 0.3, saturatedFat: 0.1};
    const add = {jsonrpc: '2.0', id: 1, method: 'tools/call', params: {name: 'add_saved_food', arguments: food}};

    const readOnly = await createToken(api, 'Read-only');
    expect((await (await mcp(request, readOnly.token, add)).json()).error.code).toBe(-32602);
    // A token from before the permission existed.
    await db.apiToken.update({where: {id: readOnly.id}, data: {canAddFoods: null}});
    expect((await (await mcp(request, readOnly.token, add)).json()).error.code).toBe(-32602);
    expect(await db.savedFoodItem.count({where: {userId: user.id}})).toBe(0);

    const {token} = await createToken(api, 'Can add', {canAddFoods: true});
    const list = await mcp(request, token, {jsonrpc: '2.0', id: 2, method: 'tools/list'});
    const tool = (await list.json()).result.tools.find(
      ({name}: {name: string}) => name === 'add_saved_food',
    );
    expect(tool.annotations).toMatchObject({readOnlyHint: false, destructiveHint: false});

    const added = await callTool(request, token, 'add_saved_food', food);
    expect(added).toMatchObject({
      isError: false,
      data: {added: {name: 'cooked rice', nutritionIs: 'per 100 g', calories: 130}},
    });
    expect(await db.foodLog.count({where: {userId: user.id}})).toBe(0);

    // Never changes a food the user has, whatever the case.
    const again = await callTool(request, token, 'add_saved_food', {...food, name: 'Cooked Rice', calories: 1});
    expect(again.isError).toBe(true);
    expect(again.data.error).toContain('already a food called "cooked rice"');
    // Energy in kJ passed as kcal, and no energy at all.
    for (const wrong of [{name: 'Oats', per100g: true, calories: 1590}, {name: 'Oats', per100g: true}, {name: 'Oats'}]) {
      expect((await callTool(request, token, 'add_saved_food', wrong)).isError).toBe(true);
    }

    const foods = await callTool(request, token, 'get_saved_foods', {search: 'RICE'});
    expect(foods.data).toMatchObject({count: 1, foods: [{name: 'cooked rice', calories: 130}]});
  });

  test("MCP-10 foods are read and added only for the token's owner", async ({
    api,
    request,
    db,
    user,
    makeUser,
  }) => {
    const other = await makeUser();
    await seedSavedFood(db, other.id, {name: 'Theirs'});
    const {token} = await createToken(api, 'Can add', {canAddFoods: true});
    expect((await callTool(request, token, 'get_saved_foods')).data.count).toBe(0);
    await callTool(request, token, 'add_saved_food', {name: 'Theirs', per100g: false, calories: 5});
    expect(await db.savedFoodItem.count({where: {userId: user.id}})).toBe(1);
    expect(await db.savedFoodItem.count({where: {userId: other.id}})).toBe(1);
  });

  test('MCP-11 each permission allows only its own tool', async ({api, request, db}) => {
    const writes = {
      canAddFoods: 'add_saved_food',
      canLogFood: 'log_food',
      canEditPlan: 'change_exercise_plan',
    };
    const writesOf = async (token: string) => {
      const list = await mcp(request, token, {jsonrpc: '2.0', id: 1, method: 'tools/list'});
      const {tools} = (await list.json()).result as {
        tools: {name: string; annotations: {readOnlyHint: boolean}}[];
      };
      return tools.filter((tool) => !tool.annotations.readOnlyHint).map((tool) => tool.name);
    };
    for (const [permission, tool] of Object.entries(writes)) {
      const {token} = await createToken(api, permission, {[permission]: true});
      expect(await writesOf(token)).toEqual([tool]);
      for (const other of Object.values(writes).filter((name) => name !== tool)) {
        const call = await mcp(request, token, {
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/call',
          params: {name: other, arguments: {}},
        });
        expect((await call.json()).error.code).toBe(-32602);
      }
    }
    // A token from before the permissions existed.
    const old = await createToken(api, 'Old');
    await db.apiToken.update({
      where: {id: old.id},
      data: {canAddFoods: null, canLogFood: null, canEditPlan: null},
    });
    expect(await writesOf(old.token)).toEqual([]);
  });

  test("MCP-12 logs food from the user's saved foods, exactly", async ({
    api,
    request,
    db,
    user,
    makeUser,
  }) => {
    await seedSavedFood(db, user.id, {name: 'Cooked rice', calories: 130, protein: 2.7, per100g: true});
    await seedSavedFood(db, user.id, {name: 'Protein shake', calories: 160, protein: 30});
    await seedSavedFood(db, (await makeUser()).id, {name: 'Theirs', calories: 1, per100g: true});
    const {token} = await createToken(api, 'Can log', {canLogFood: true});

    const logged = await callTool(request, token, 'log_food', {
      savedFoods: [{name: 'cooked rice', grams: 76}, {name: 'Protein shake'}],
    });
    expect(logged).toMatchObject({
      isError: false,
      data: {logged: {date: daysAgoIn(0), name: '76g Cooked rice, Protein shake', calories: 258.8, protein: 32.1}},
    });
    expect(await db.foodLog.findMany({where: {userId: user.id}})).toEqual([
      expect.objectContaining({name: '76g Cooked rice, Protein shake', calories: 258.8}),
    ]);

    // Nothing is logged when part of the meal isn't clear, or isn't theirs.
    for (const wrong of [
      {savedFoods: [{name: 'Cooked rice', grams: 76}, {name: 'rice', grams: 10}]},
      {savedFoods: [{name: 'Cooked rice'}]},
      {savedFoods: [{name: 'Theirs', grams: 10}]},
      {savedFoods: [{name: 'Cooked rice', grams: 76}], calories: 5},
      {savedFoods: []},
    ]) {
      expect((await callTool(request, token, 'log_food', wrong)).isError).toBe(true);
    }
    expect(await db.foodLog.count({where: {userId: user.id}})).toBe(1);
  });

  test('MCP-13 logs other food with given numbers, today or earlier', async ({api, request, db, user}) => {
    const {token} = await createToken(api, 'Can log', {canLogFood: true});
    const logged = await callTool(request, token, 'log_food', {
      name: '2 eggs',
      kilojoules: 586,
      protein: 12.6,
      fat: 9.5,
      saturatedFat: 3.1,
      date: daysAgoIn(1),
      time: '19:30',
    });
    expect(logged.isError).toBe(false);
    expect(logged.data.logged).toMatchObject({name: '2 eggs', calories: 140.1, date: daysAgoIn(1)});
    expect(logged.data.note).toContain('carbs');

    const read = await callTool(request, token, 'get_food_logs');
    expect(read.data.entries).toEqual([
      expect.objectContaining({name: '2 eggs', date: daysAgoIn(1), time: '19:30'}),
    ]);

    const food = {name: 'Toast', calories: 90};
    for (const wrong of [
      {...food, date: daysAgoIn(-1)},
      {...food, date: 'yesterday'},
      {...food, time: '7pm'},
      {...food, fat: 1, saturatedFat: 2},
      {...food, calories: -1},
      {name: 'Toast'},
      {calories: 90},
      {},
    ]) {
      expect((await callTool(request, token, 'log_food', wrong)).isError).toBe(true);
    }
    expect(await db.foodLog.count({where: {userId: user.id}})).toBe(1);
  });

  test('MCP-14 adds to the exercise plan and changes it, but never deletes', async ({
    api,
    request,
    db,
    user,
    makeUser,
  }) => {
    const dip = await seedExerciseGoal(db, user.id, {
      name: 'Bench dip',
      sets: 3,
      reps: 12,
      notes: 'Slow',
      days: [1, 5],
    });
    const theirs = await seedExerciseGoal(db, (await makeUser()).id, {name: 'Theirs', days: [1]});
    const {token} = await createToken(api, 'Can plan', {canEditPlan: true});
    const change = (args: Record<string, unknown>) =>
      callTool(request, token, 'change_exercise_plan', args);

    const press = {
      operation: 'add',
      catalogId: 'decline-dumbbell-press',
      days: ['Friday'],
      sets: 3,
      reps: 12,
      weight: 16,
    };
    const added = await change(press);
    expect(added).toMatchObject({isError: false, data: {added: {name: 'Decline dumbbell press'}}});
    const updated = await change({operation: 'update', exerciseId: dip.id, days: ['Monday']});
    expect(updated.isError).toBe(false);
    expect(updated.data.changes).toEqual([{label: 'Days', before: 'Mon, Fri', after: 'Mon'}]);

    const {data} = await callTool(request, token, 'get_exercise_plan');
    expect(data.plan).toEqual([
      expect.objectContaining({id: dip.id, name: 'Bench dip', days: ['Monday'], detail: '3 × 12', notes: 'Slow'}),
      expect.objectContaining({
        id: added.data.added.id,
        catalogId: 'decline-dumbbell-press',
        days: ['Friday'],
        detail: '3 × 12 @ 16',
      }),
    ]);

    for (const wrong of [
      press, // Already in the plan.
      {...press, catalogId: 'made-up'},
      {operation: 'add', catalogId: 'push-up', sets: 3, reps: 10},
      {operation: 'update', exerciseId: theirs.id, days: ['Friday']},
      {operation: 'remove', exerciseId: dip.id},
    ]) {
      expect((await change(wrong)).isError).toBe(true);
    }
    expect(await db.exerciseGoal.count({where: {userId: user.id}})).toBe(2);
    expect(await db.exerciseGoal.findMany({where: {id: theirs.id}})).toEqual([
      expect.objectContaining({name: 'Theirs', daysMask: theirs.daysMask}),
    ]);
  });

  test('MCP-08 GET is not offered and browsers from other origins are refused', async ({
    api,
    request,
  }) => {
    const {token} = await createToken(api);
    expect((await request.get('/api/mcp')).status()).toBe(405);
    const crossOrigin = await request.post('/api/mcp', {
      headers: {Authorization: `Bearer ${token}`, Origin: 'https://evil.example'},
      data: {jsonrpc: '2.0', id: 1, method: 'ping'},
    });
    expect(crossOrigin.status()).toBe(403);
  });
});
