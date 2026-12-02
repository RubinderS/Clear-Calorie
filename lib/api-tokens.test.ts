import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  TOKEN_PREFIX,
  bearerToken,
  generateApiToken,
  hashApiToken,
  tokenDisplayPrefix,
} from './api-tokens';

test('generates distinct, prefixed, URL-safe tokens', () => {
  const a = generateApiToken();
  const b = generateApiToken();
  assert.notEqual(a, b);
  assert.match(a, /^cc_[A-Za-z0-9_-]{43}$/);
});

test('hashes deterministically to hex without keeping the token', () => {
  const token = generateApiToken();
  const hash = hashApiToken(token);
  assert.equal(hash, hashApiToken(token));
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.ok(!hash.includes(token.slice(TOKEN_PREFIX.length)));
});

test('keeps a short display prefix', () => {
  assert.equal(tokenDisplayPrefix('cc_abcdefghijk'), 'cc_abcdef');
});

test('reads only ClearCalorie bearer tokens', () => {
  assert.equal(bearerToken('Bearer cc_abc'), 'cc_abc');
  assert.equal(bearerToken('bearer   cc_abc '), 'cc_abc');
  assert.equal(bearerToken('Bearer other_abc'), null);
  assert.equal(bearerToken('Basic cc_abc'), null);
  assert.equal(bearerToken('Bearer cc_a cc_b'), null);
  assert.equal(bearerToken(''), null);
  assert.equal(bearerToken(null), null);
});
