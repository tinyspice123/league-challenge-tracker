import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { makeSnapshot, parseRiotId } from '../scripts/lib.mjs';

test('tracked profiles contain the two expected EUW Riot IDs', async () => {
  const profiles = JSON.parse(await readFile('profiles.json', 'utf8'));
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
});

test('challenge API data becomes a dashboard snapshot', () => {
  const snapshot = makeSnapshot(
    { gameName: 'Test', tagLine: 'EUW' },
    { totalChallengePoints: 1234, challenges: [
      { challengeId: 101, value: 7, level: 'Gold' },
      { challengeId: 102, value: 9 }
    ] },
    '2026-12-12T00:00:00.000Z'
  );
  assert.equal(snapshot.points, 1234);
  assert.deepEqual(snapshot.records['101'], { value: '7', tier: 'Gold' });
  assert.deepEqual(snapshot.records['102'], { value: '9', tier: null });
});
