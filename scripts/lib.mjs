export function parseRiotId(value) {
  const separator = value.lastIndexOf('#');
  if (separator <= 0) return null;
  const gameName = value.slice(0, separator).trim();
  const tagLine = value.slice(separator + 1).trim();
  if (!gameName || !tagLine || gameName.length > 32 || tagLine.length > 8) return null;
  if ([gameName, tagLine].some(part => /[\u0000-\u001f\u007f]/u.test(part))) return null;
  return { gameName, tagLine };
}

export function makeSnapshot(account, player, updatedAt = new Date().toISOString()) {
  const records = Object.fromEntries((player.challenges ?? []).flatMap(challenge => {
    if (challenge?.challengeId === undefined || challenge?.value === undefined) return [];
    return [[String(challenge.challengeId), {
      value: String(challenge.value),
      tier: challenge.level ?? null
    }]];
  }));
  return {
    updatedAt,
    points: Number(player.totalChallengePoints ?? 0),
    records,
    tables: {},
    source: 'riot-api',
    account: { gameName: account.gameName, tagLine: account.tagLine }
  };
}
