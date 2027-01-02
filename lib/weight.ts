import {z} from 'zod';
import * as weightLogs from '@/lib/data/weight-logs';

export const weightSchema = z.object({
  weight: z.number().positive(),
});

export type WeightInput = z.infer<typeof weightSchema>;

/** Logs a weigh-in, now unless `loggedAt` is given. An `id` makes it safe to send again. */
export function createWeightLog(
  userId: string,
  input: WeightInput,
  loggedAt?: Date,
  id?: string,
) {
  return weightLogs.createWeightLog(userId, input.weight, loggedAt, id);
}
