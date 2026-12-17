import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { makeSnapshot, parseRiotId } from '../scripts/lib.mjs';

test('tracked profiles contain the two expected EUW Riot IDs', async () => {
  const profiles = JSON.parse(await readFile('profiles.json', 'utf8'));
  assert.equal(new Set(profiles.map(profile => profile.slug)).size, profiles.length);
  assert.ok(profiles.every(profile => /^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(profile.slug)));
  assert.deepEqual(profiles.map(profile => profile.riotId), [
    'DahidDarling#Dahid',
    'EmeraldDarling#Mirka'
  ]);
  for (const profile of profiles) assert.ok(parseRiotId(profile.riotId));
});

test('Riot IDs are split into game name and tag', () => {
  assert.deepEqual(parseRiotId('EmeraldDarling#Mirka'), {
    gameName: 'EmeraldDarling', tagLine: 'Mirka'
  });
  assert.equal(parseRiotId('missing-tag'), null);
  assert.equal(parseRiotId(undefined), null);
  assert.equal(parseRiotId({}), null);
  assert.equal(parseRiotId('#tag'), null);
  assert.equal(parseRiotId('name#'), null);
  assert.equal(parseRiotId('name#tag\u0000'), null);
  assert.equal(parseRiotId('a'.repeat(33) + '#tag'), null);
});

test('challenge API data becomes a dashboard snapshot', () => {
  const snapshot = makeSnapshot(
    { gameName: 'Test', tagLine: 'EUW' },
    { source: 'leagueofchallenges.com', pointsUpdatedAt: '2026-12-10T00:00:00.000Z', totalChallengePoints: 1234, challenges: [
      { challengeId: 101, value: 7, level: 'Gold' },
      { challengeId: 102, value: 9 }
    ] },
    '2026-12-12T00:00:00.000Z'
  );
  assert.equal(snapshot.points, 1234);
  assert.equal(snapshot.source, 'leagueofchallenges.com');
  assert.equal(snapshot.pointsUpdatedAt, '2026-12-10T00:00:00.000Z');
  assert.deepEqual(snapshot.records['101'], { value: '7', tier: 'Gold' });
  assert.deepEqual(snapshot.records['102'], { value: '9', tier: null });
});

test('scraped records are preserved in the dashboard snapshot', () => {
  const snapshot = makeSnapshot(
    { gameName: 'Test', tagLine: 'EUW' },
    {
      points: 987,
      records: {
        201: { value: '1.2k', tier: 'Gold' },
        202: { value: '0', tier: 'Master', capped: true, target: '100' }
      },
      tables: { Harmony: { Alpha: 4 } }
    }
  );
  assert.equal(snapshot.points, 987);
  assert.deepEqual(snapshot.records['201'], { value: '1.2k', tier: 'Gold' });
  assert.deepEqual(snapshot.records['202'], {
    value: '0', tier: 'Master', capped: true, target: '100'
  });
  assert.deepEqual(snapshot.tables, { Harmony: { Alpha: 4 } });
  assert.equal(snapshot.source, 'challenges.lol');
});
