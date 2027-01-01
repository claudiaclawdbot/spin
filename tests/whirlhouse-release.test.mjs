import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { classify } = require('../scripts/lib/whirlhouse-release.js');
const candidate = 'a'.repeat(40);
const other = 'b'.repeat(40);
const deployed = '2026-01-01T00:00:00.000Z';
const start = Date.parse(deployed);
const week = 7 * 24 * 60 * 60 * 1000;
const live = { commit: candidate, fullTraffic: true, healthy: true, outputMatches: true, deployed };
const input = { candidate, reviewed: true, ci: candidate, approval: candidate, rollback: true, held: false, now: start, live };
const stage = changes => classify({ ...input, ...changes }).stage;
const observed = changes => stage({ live: { ...live, ...changes } });

test('hold and independent review precede other release gates', () => {
  assert.equal(stage({ held: true, candidate: 'bad', reviewed: false }), 'Held');
  for (const held of [undefined, null, 0, 'false']) assert.equal(stage({ held }), 'Held');
  for (const value of ['', 'A'.repeat(40), 'a'.repeat(39), null]) assert.equal(stage({ candidate: value }), 'Review');
  for (const reviewed of [false, undefined, 1, 'true']) assert.equal(stage({ reviewed }), 'Review');
  assert.equal(classify({ ...input, candidate: 'untrusted' }).revision, '');
});

test('CI, approval, and rollback must refer to the reviewed candidate', () => {
  assert.equal(stage({ ci: other }), 'CI');
  assert.equal(stage({ approval: other }), 'Authorization');
  for (const rollback of [false, undefined, 1, 'true']) assert.equal(stage({ rollback }), 'Authorization');
  assert.equal(stage({ live: null }), 'Ready');
  assert.equal(observed({ commit: other, outputMatches: false }), 'Ready');
  assert.match(classify({ ...input, live: null }).next, /supervised/i);
});

test('live evidence must be valid, healthy, complete and matching', () => {
  for (const changes of [
    { commit: 'bad' }, { healthy: false }, { fullTraffic: false }, { outputMatches: false },
    { healthy: 'true' }, { fullTraffic: 1 }, { outputMatches: undefined },
    { deployed: '2026-02-30T00:00:00Z' }, { deployed: 'invalid' },
    { deployed: '2026-01-01T00:00:00+00:00' }, { deployed: '2026-01-02T00:00:00Z' }
  ]) assert.equal(observed(changes), 'Check');
  assert.equal(stage({ live: {} }), 'Check');
  assert.equal(stage({ now: NaN }), 'Check');
  assert.equal(observed({ commit: other, healthy: false }), 'Check');
});

test('measurement reaches evaluation exactly seven days after deployment', () => {
  assert.equal(stage({ now: start }), 'Measure');
  assert.equal(stage({ now: start + week - 1 }), 'Measure');
  assert.equal(stage({ now: start + week }), 'Evaluate');
  assert.equal(stage({ now: start + week + 1 }), 'Evaluate');
  assert.deepEqual(Object.keys(classify(input)).sort(), ['detail', 'next', 'revision', 'stage']);
  assert.ok(Object.values(classify(input)).every(value => typeof value === 'string'));
});
