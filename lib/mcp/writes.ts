import {z} from 'zod';
import type {TokenPermission} from '@/lib/api-tokens';
import {ToolInputError, resolveLogDate} from '@/lib/chat/helpers';
import {
  buildPlanChange,
  planChangeArgsSchema,
  planChangeRows,
  planChangeSchema,
} from '@/lib/chat/plan-change';
import {PLAN_CHANGE_PROPERTIES, savedFoodResult} from '@/lib/chat/tools';
import {listExerciseGoals} from '@/lib/data/exercise-goals';
import {createSavedFood, listSavedFood} from '@/lib/data/saved-items';
import {ExerciseGoalNotFoundError, saveExerciseGoal} from '@/lib/exercise-plan';
import {createFoodLog, foodSchema} from '@/lib/food';
import {
  FoodExistsError,
  NEW_FOOD_PROPERTIES,
  kcalOf,
  missingMacrosNote,
  newFoodSchema,
  toSavedFood,
} from '@/lib/saved-food';
import {getLogTime, getTodayDate} from '@/lib/timezone';
import {mealFromSavedFoods} from './meal';
import type {McpTool} from './protocol';

// The tools that change data. There is no Confirm card here as in the chat, so
// each needs a permission the user gave the token, and none can delete.

type WriteContext = {userId: string; timeZone: string};

type WriteTool = McpTool & {
  permission: TokenPermission;
  /** What it can do, for the server's instructions. */
  summary: string;
  call: (args: Record<string, unknown>, ctx: WriteContext) => Promise<unknown>;
};

/** Checks the arguments first; an error the model can fix is returned, not thrown. */
function defineWriteTool<S extends z.ZodTypeAny>({
  schema,
  run,
  ...tool
}: Omit<WriteTool, 'call'> & {
  schema: S;
  run: (args: z.infer<S>, ctx: WriteContext) => Promise<unknown>;
}): WriteTool {
  return {
    ...tool,
    async call(args, ctx) {
      const parsed = schema.safeParse(args);
      if (!parsed.success) {
        return {
          error: 'Invalid arguments',
          issues: parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`),
        };
      }
      try {
        return await run(parsed.data, ctx);
      } catch (error) {
        if (error instanceof ToolInputError) return {error: error.message};
        throw error;
      }
    },
  };
}

const ADDS = {readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false};

const addSavedFood = defineWriteTool({
  name: 'add_saved_food',
  permission: 'canAddFoods',
  summary: 'add a food to the Foods page (add_saved_food)',
  description:
    "Adds one food to the user's Foods page, to log later. It logs nothing as eaten, and never changes a food they already have. Use only when the user asks to add or save foods. Use numbers from the user, a label or a source you looked up, and tell the user when they are your own estimate. One call per food; call get_saved_foods first to avoid duplicates.",
  inputSchema: {
    type: 'object',
    properties: NEW_FOOD_PROPERTIES,
    required: ['name', 'per100g'],
  },
  annotations: ADDS,
  schema: newFoodSchema,
  async run(args, {userId}) {
    const result = toSavedFood(args);
    if ('error' in result) return result;
    try {
      const added = await createSavedFood(userId, result.food);
      return {added: savedFoodResult(added), note: result.note};
    } catch (error) {
      if (error instanceof FoodExistsError) {
        return {error: `${error.message} The user can edit it on the Foods page.`};
      }
      throw error;
    }
  },
});

const amount = z.number().finite().min(0);
const {calories, kilojoules, protein, carbs, fat, saturatedFat} = NEW_FOOD_PROPERTIES;

const logFood = defineWriteTool({
  name: 'log_food',
  permission: 'canLogFood',
  summary: 'log food the user ate (log_food)',
  description:
    "Logs food the user ate as one entry, today or on an earlier day. It is saved straight away and can't be undone from here, so use it only when the user asks to log something, call it once per meal or snack, and don't repeat a call that worked. First call get_saved_foods: for foods on the user's Foods page pass savedFoods, and the app calculates the nutrition from their own numbers. Otherwise pass name with the nutrition of the whole amount eaten, and tell the user when the numbers are your own estimate. Pass one or the other; a meal with both kinds takes two calls.",
  inputSchema: {
    type: 'object',
    properties: {
      savedFoods: {
        type: 'array',
        description: "Foods from the user's Foods page that they ate, logged together as one entry",
        items: {
          type: 'object',
          properties: {
            name: {type: 'string', description: 'The name exactly as get_saved_foods gives it'},
            grams: {type: 'number', description: 'Grams eaten; required when its nutrition is per 100 g'},
            serves: {type: 'number', description: 'Serves eaten when its nutrition is per serve; defaults to 1'},
          },
          required: ['name'],
        },
      },
      name: {type: 'string', description: 'For food that is not saved: what was eaten, with quantities, e.g. "2 eggs, 1 slice toast"'},
      calories: {...calories, description: 'kcal for the whole amount eaten'},
      kilojoules: {...kilojoules, description: 'Energy of the whole amount in kJ, when that is what the label or user gave. Pass this or calories, not both'},
      protein,
      carbs,
      fat,
      saturatedFat,
      date: {type: 'string', description: 'The day it was eaten, yyyy-MM-dd, when the user says an earlier day; omit for today. Never a future day'},
      time: {type: 'string', description: 'When it was eaten, 24-hour HH:mm, if the user said; omit otherwise'},
    },
  },
  annotations: ADDS,
  schema: z.object({
    savedFoods: z
      .array(
        z.object({
          name: z.string().trim().min(1),
          grams: z.number().positive().max(10_000).optional(),
          serves: z.number().positive().max(100).optional(),
        }),
      )
      .min(1)
      .max(20)
      .optional(),
    name: z.string().trim().min(1).max(300).optional(),
    calories: amount.optional(),
    kilojoules: amount.optional(),
    protein: amount.optional(),
    carbs: amount.optional(),
    fat: amount.optional(),
    saturatedFat: amount.optional(),
    date: z.string().optional(),
    time: z.string().optional(),
  }),
  async run({savedFoods, date: day, time: at, ...own}, {userId, timeZone}) {
    const {date, time} = resolveLogDate({date: day, time: at}, getTodayDate(timeZone));

    let entry: unknown;
    let note: string | undefined;
    if (savedFoods) {
      if (Object.values(own).some((value) => value !== undefined)) {
        return {error: 'Pass savedFoods on its own, or name with the nutrition; not both. Nothing was logged.'};
      }
      const result = mealFromSavedFoods(savedFoods, await listSavedFood(userId));
      if ('error' in result) return result;
      entry = result.meal;
    } else {
      const kcal = kcalOf(own);
      if (!own.name || kcal === undefined) {
        return {error: 'Pass savedFoods, or name with calories or kilojoules.'};
      }
      entry = {...own, calories: kcal};
      note = missingMacrosNote(own);
    }

    const parsed = foodSchema.safeParse(entry);
    if (!parsed.success) return {error: `${parsed.error.issues[0].message}.`};
    const loggedAt = getLogTime(date, time, timeZone);
    if (!loggedAt) return {error: `Invalid "date": ${date}.`};
    const log = await createFoodLog(userId, parsed.data, loggedAt);
    return {
      logged: {
        date,
        time,
        name: log.name,
        calories: log.calories,
        protein: log.protein,
        carbs: log.carbs,
        fat: log.fat,
        saturatedFat: log.saturatedFat,
      },
      note,
    };
  },
});

const changeExercisePlan = defineWriteTool({
  name: 'change_exercise_plan',
  permission: 'canEditPlan',
  summary: 'add or change exercises in the weekly plan (change_exercise_plan)',
  description:
    "Adds one exercise to the user's weekly exercise plan, or changes one in it. It is saved straight away, so use it only when the user asks to change their plan or agrees to a suggested change, and tell them what changed. Call get_exercise_plan first for the exercise ids and current values. One call per exercise. For update, pass only the fields that change; days replaces all its days, so taking an exercise off one day means passing the others. Only built-in exercises can be added: call search_exercise_catalog and pass its catalogId. To add or change a sequence (several built-in exercises done back to back with breaks, ticked off as one), pass name and steps instead of catalogId and sets. It can't delete an exercise; the user does that on the Exercise plan page.",
  inputSchema: {
    type: 'object',
    properties: {
      ...PLAN_CHANGE_PROPERTIES,
      operation: {type: 'string', enum: ['add', 'update']},
      exerciseId: {type: 'string', description: 'The exercise id from get_exercise_plan; required for update'},
    },
    required: ['operation'],
  },
  // An update replaces what was there.
  annotations: {...ADDS, destructiveHint: true},
  schema: planChangeArgsSchema.extend({operation: z.enum(['add', 'update'])}),
  async run(args, {userId, timeZone}) {
    const change = planChangeSchema.parse(buildPlanChange(args, await listExerciseGoals(userId)));
    if (change.operation === 'remove') throw new Error('Exercises are not deleted over MCP.');
    // Only the exercise as just read, so an edit made meanwhile isn't overwritten.
    const target =
      change.operation === 'update'
        ? {id: change.goalId, updatedAt: new Date(change.updatedAt)}
        : undefined;
    try {
      const goal = await saveExerciseGoal(userId, timeZone, change.goal, target);
      return {
        [change.operation === 'add' ? 'added' : 'updated']: {id: goal.id, name: goal.name},
        changes: planChangeRows(change).map(({label, before, after}) => ({label, before, after})),
      };
    } catch (error) {
      if (error instanceof ExerciseGoalNotFoundError) {
        return {error: 'This exercise was changed or removed meanwhile. Call get_exercise_plan and try again.'};
      }
      throw error;
    }
  },
});

export const WRITE_TOOLS: readonly WriteTool[] = [addSavedFood, logFood, changeExercisePlan];
