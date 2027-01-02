// How the app tells the server about a log it may send more than once, or
// that it kept while offline. Sent as headers so the bodies stay the same.

/** Chosen by the app, so sending the same log again can't save it twice. */
export const LOG_ID_HEADER = 'x-log-id';
/**
 * How long ago it was logged, in milliseconds. An age rather than a time, as
 * the device's clock may be off.
 */
export const LOG_AGE_HEADER = 'x-log-age';

/** The id and time to save a log with; undefined means a new id, and now. */
export function readLogHeaders(
  headers: Headers,
  now = Date.now(),
): {id?: string; loggedAt?: Date} {
  const id = headers.get(LOG_ID_HEADER);
  const age = headers.get(LOG_AGE_HEADER);
  return {
    id: id && /^[\w-]{10,64}$/.test(id) ? id : undefined,
    loggedAt: age && /^\d{1,12}$/.test(age) ? new Date(now - Number(age)) : undefined,
  };
}
