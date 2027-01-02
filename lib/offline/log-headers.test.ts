import assert from 'node:assert/strict';
import {test} from 'node:test';
import {LOG_AGE_HEADER, LOG_ID_HEADER, readLogHeaders} from './log-headers';

const NOW = Date.parse('2026-03-10T12:00:00Z');
const read = (headers: Record<string, string>) => readLogHeaders(new Headers(headers), NOW);

test('a log without headers gets a new id, now', () => {
  assert.deepEqual(read({}), {id: undefined, loggedAt: undefined});
});

test('a kept log has its id and the time it was made', () => {
  assert.deepEqual(read({[LOG_ID_HEADER]: 'V1StGXR8_Z5jdHi6B-myT', [LOG_AGE_HEADER]: '3600000'}), {
    id: 'V1StGXR8_Z5jdHi6B-myT',
    loggedAt: new Date('2026-03-10T11:00:00Z'),
  });
});

test('malformed headers are ignored, so nothing is logged in the future', () => {
  assert.deepEqual(read({[LOG_ID_HEADER]: 'a b', [LOG_AGE_HEADER]: '-5'}), {
    id: undefined,
    loggedAt: undefined,
  });
  assert.equal(read({[LOG_AGE_HEADER]: 'NaN'}).loggedAt, undefined);
});
