// Public endpoint used by DarkIntaqt's Challenges.GG frontend (no API key).
export const fallbackSource = 'challenges.gg';

export function normalizeFallback(account, payload) {
  if (typeof payload?.gameName !== 'string' || typeof payload?.tagLine !== 'string' ||
      payload.gameName.toLowerCase() !== account.gameName.toLowerCase() ||
      payload.tagLine.toLowerCase() !== account.tagLine.toLowerCase()) {
    throw new Error('Fallback returned a different Riot ID.');
  }
  const points = payload.summoner?.totalPoints;
  if (!Number.isSafeInteger(points) || points < 0 || !Array.isArray(payload.challenges) ||
      payload.challenges.length < 20) {
    throw new Error('Fallback returned incomplete challenge data.');
  }
  const records = {};
  for (const challenge of payload.challenges) {
    if (!Number.isSafeInteger(challenge?.challengeId) || challenge.challengeId < 0 ||
        typeof challenge.value !== 'number' || !Number.isFinite(challenge.value) || challenge.value < 0 ||
        typeof challenge.tier !== 'string' ||
        !/^(NONE|UNRANKED|NONCHALLENGE|IRON|BRONZE|SILVER|GOLD|PLATINUM|DIAMOND|MASTER|GRANDMASTER|CHALLENGER)$/iu.test(challenge.tier) ||
        Object.hasOwn(records, challenge.challengeId)) {
      throw new Error('Fallback returned invalid or duplicate challenge records.');
    }
    records[challenge.challengeId] = {
      value: String(challenge.value),
      tier: challenge.tier[0].toUpperCase() + challenge.tier.slice(1).toLowerCase()
    };
  }
  return { points, records, tables: {}, source: fallbackSource };
}

export async function fetchFallback(account, request = fetch) {
  const response = await request(
    `https://challenges.gg/api/challenges/by-riot-id/${encodeURIComponent(account.gameName)}/${encodeURIComponent(account.tagLine)}`,
    { signal: AbortSignal.timeout(45000), headers: { Accept: 'application/json' } }
  );
  if (!response.ok) throw new Error(`Challenges.GG returned HTTP ${response.status}.`);
  return normalizeFallback(account, await response.json());
}

// Every source gets a chance, including when another source changes its markup.
export async function firstAvailable(sources, warn = console.warn) {
  const errors = [];
  for (const source of sources) {
    try {
      return await source.load();
    } catch (error) {
      errors.push(error);
      warn(`${source.name}: ${error.message}`);
    }
  }
  throw new AggregateError(errors, 'All challenge sources failed.');
}
