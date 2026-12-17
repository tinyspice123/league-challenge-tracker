export function parseRiotId(value) {
  if (typeof value !== 'string') return null;
  const separator = value.lastIndexOf('#');
  if (separator <= 0) return null;
  const gameName = value.slice(0, separator).trim();
  const tagLine = value.slice(separator + 1).trim();
  if (!gameName || !tagLine || gameName.length > 32 || tagLine.length > 8) return null;
  if ([gameName, tagLine].some(part => /[\u0000-\u001f\u007f]/u.test(part))) return null;
  return { gameName, tagLine };
}

export function makeSnapshot(account, player, updatedAt = new Date().toISOString()) {
  const sourceRecords = player.records
    ? Object.entries(player.records).map(([challengeId, record]) => ({ challengeId, ...record }))
    : (player.challenges ?? []);
  const records = Object.fromEntries(sourceRecords.flatMap(challenge => {
    if (challenge?.challengeId === undefined || challenge?.value === undefined) return [];
    const record = {
      value: String(challenge.value),
      tier: challenge.tier ?? challenge.level ?? null
    };
    if (challenge.capped === true) record.capped = true;
    if (challenge.target !== undefined) record.target = String(challenge.target);
    return [[String(challenge.challengeId), record]];
  }));
  return {
    updatedAt,
    points: Number(player.totalChallengePoints ?? player.points ?? 0),
    records,
    tables: player.tables ?? {},
    source: player.source ?? 'challenges.lol',
    ...(player.pointsUpdatedAt ? { pointsUpdatedAt: player.pointsUpdatedAt } : {}),
    account: { gameName: account.gameName, tagLine: account.tagLine }
  };
}
