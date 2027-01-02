/**
 * Runs `create`. If its id was already used, because a log was sent again
 * after its first answer got lost, returns what was saved then.
 */
export async function createOnce<T>(
  create: () => Promise<T>,
  findExisting: () => Promise<T | null>,
): Promise<T> {
  try {
    return await create();
  } catch (error) {
    const existing = isUniqueViolation(error) ? await findExisting() : null;
    if (existing) return existing;
    throw error;
  }
}

/** True when a write failed because it would duplicate a unique key. */
export function isUniqueViolation(error: unknown) {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 11000
  );
}
