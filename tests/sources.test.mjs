import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchFallback, firstAvailable, normalizeFallback } from '../scripts/sources.mjs';
import { makeSnapshot } from '../scripts/lib.mjs';

const account = { gameName: 'Test Player', tagLine: 'EUW' };
function fixture() {
  return {
    ...account, summoner: { totalPoints: 12345 },
    challenges: Array.from({ length: 20 }, (_, index) => ({
      challengeId: 100 + index, value: 1500 + index, tier: index ? 'GOLD' : 'MASTER'
    }))
  };
}

test('fallback preserves exact counts, Master progress, tiers and source in snapshots', async () => {
  const player = await fetchFallback(account, async (url, options) => {
    assert.equal(url, 'https://challenges.gg/api/challenges/by-riot-id/Test%20Player/EUW');
    assert.ok(options.signal instanceof AbortSignal);
    return { ok: true, json: async () => fixture() };
  });
  const snapshot = makeSnapshot(account, player);
  assert.equal(snapshot.points, 12345);
  assert.equal(snapshot.source, 'challenges.gg');
  assert.equal(Object.keys(snapshot.records).length, 20);
  assert.deepEqual(snapshot.records[100], { value: '1500', tier: 'Master' });
  assert.deepEqual(snapshot.records[101], { value: '1501', tier: 'Gold' });
});

test('fallback rejects wrong accounts, partial results and malformed records', () => {
  for (const mutate of [
    data => { data.gameName = 'Someone else'; },
    data => { data.tagLine = 'OTHER'; },
    data => { data.summoner.totalPoints = '12345'; },
    data => { data.challenges.length = 5; },
    data => { data.challenges[0].value = -1; },
    data => { data.challenges[0].value = NaN; },
    data => { data.challenges[0].tier = 'Unknown'; },
    data => { data.challenges[0].challengeId = 101; }
  ]) {
    const data = fixture();
    mutate(data);
    assert.throws(() => normalizeFallback(account, data));
  }
});

test('fallback reports HTTP failures without trying to normalize error responses', async () => {
  await assert.rejects(fetchFallback(account, async () => ({ ok: false, status: 522 })), /HTTP 522/);
});

test('source selection uses primary when healthy and fallback on outages or parser failure', async () => {
  const data = normalizeFallback(account, fixture());
  for (const message of [null, 'HTTP 522', 'Challenge rows were not found.']) {
    let fallbackCalls = 0;
    const primary = { points: 999 };
    const result = await firstAvailable([
      { name: 'primary', load: async () => { if (message) throw new Error(message); return primary; } },
      { name: 'fallback', load: async () => { fallbackCalls++; return data; } }
    ], () => {});
    assert.equal(result, message ? data : primary);
    assert.equal(fallbackCalls, message ? 1 : 0);
  }
});

test('all-source failures are reported together instead of inventing an empty snapshot', async () => {
  await assert.rejects(firstAvailable([
    { name: 'primary', load: async () => { throw new Error('HTTP 522'); } },
    { name: 'fallback', load: async () => { throw new Error('HTTP 503'); } }
  ], () => {}), error => error instanceof AggregateError && error.errors.length === 2);
});
