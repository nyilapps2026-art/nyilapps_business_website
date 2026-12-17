import test from 'node:test';
import assert from 'node:assert/strict';
import { isIsoDate } from './finance.mjs';

test('accepts valid ISO calendar dates', () => {
  assert.equal(isIsoDate('2026-12-17'), true);
  assert.equal(isIsoDate('2024-02-29'), true);
  assert.equal(isIsoDate('2000-02-29'), true);
});

test('rejects impossible calendar dates', () => {
  assert.equal(isIsoDate('2026-02-29'), false);
  assert.equal(isIsoDate('2026-02-30'), false);
  assert.equal(isIsoDate('2026-13-01'), false);
  assert.equal(isIsoDate('2026-00-10'), false);
  assert.equal(isIsoDate('2026-04-31'), false);
});

test('rejects malformed and non-string values', () => {
  for (const value of ['', '2026-1-01', '17-12-2026', '2026/12/17', null, undefined, 20261217]) {
    assert.equal(isIsoDate(value), false);
  }
});
