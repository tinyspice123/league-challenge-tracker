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

export function normalizeLeagueProfile(account, data, previous) {
  if (data.riotId?.toLowerCase() !== `${account.gameName}#${account.tagLine}`.toLowerCase() || data.region !== 'EU West') {
    throw new Error('League of Challenges returned a different account or region.');
  }
  if (!Number.isSafeInteger(previous?.points) || previous.points < 0 ||
      !Number.isFinite(Date.parse(previous.pointsUpdatedAt ?? previous.updatedAt)) ||
      previous.account?.gameName?.toLowerCase() !== account.gameName.toLowerCase() ||
      previous.account?.tagLine?.toLowerCase() !== account.tagLine.toLowerCase()) {
    throw new Error('A verified previous total is required for the limited fallback.');
  }
  const records = {};
  for (const card of data.cards ?? []) {
    if (!/^\d+$/u.test(card.id ?? '') ||
        !/^(none|unranked|iron|bronze|silver|gold|platinum|diamond|master|grandmaster|challenger)$/iu.test(card.tier ?? '')) {
      throw new Error('League of Challenges returned an invalid challenge card.');
    }
    const tier = card.tier[0].toUpperCase() + card.tier.slice(1).toLowerCase();
    let record;
    if (card.maxed) {
      // The completed-card progress bar uses a generic 100/100, not an actual count.
      const label = /^(Master|Grandmaster|Challenger)$/u.test(tier) ? 'Master+'
        : /^(None|Unranked)$/u.test(tier) ? 'Maxed' : `${tier}+`;
      record = { value: label, tier, capped: true };
    } else {
      if (!/^\d+(?:\.\d+)?$/u.test(card.value ?? '') || !Number.isFinite(Number(card.value))) {
        throw new Error('League of Challenges returned an invalid progress count.');
      }
      record = { value: card.value, tier };
    }
    if (records[card.id] && JSON.stringify(records[card.id]) !== JSON.stringify(record)) {
      throw new Error('League of Challenges returned conflicting duplicate cards.');
    }
    records[card.id] = record;
  }
  if (Object.keys(records).length < 20) throw new Error('League of Challenges returned too few challenge cards.');
  return {
    points: previous.points, pointsUpdatedAt: previous.pointsUpdatedAt ?? previous.updatedAt,
    records, tables: {}, source: 'leagueofchallenges.com'
  };
}

export async function scrapeLeagueProfile(page, account, previous) {
  const url = `https://leagueofchallenges.com/search.php?name=${encodeURIComponent(account.gameName + '#' + account.tagLine)}&region=EUW`;
  const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  if (!response?.ok()) throw new Error(`League of Challenges returned HTTP ${response?.status() ?? 'unknown'}.`);
  await page.waitForSelector('.summoner-name', { timeout: 15000 });
  const data = await page.evaluate(() => ({
    riotId: document.querySelector('.summoner-name')?.textContent.trim(),
    region: document.querySelector('.server-name')?.textContent.trim(),
    cards: [...document.querySelectorAll('.challenge-card')].map(card => ({
      id: new URL(card.querySelector('a[href*="challenge.php?id="]')?.href ?? location.href).searchParams.get('id'),
      tier: [...card.classList].find(name => name.startsWith('border-'))?.slice(7),
      // Read the attribute: progress.value clamps values above max (e.g. 122/59).
      value: card.querySelector('progress')?.getAttribute('value'),
      maxed: card.querySelector('.progress-points')?.textContent.trim() === 'Maxed'
    }))
  }));
  return normalizeLeagueProfile(account, data, previous);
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
