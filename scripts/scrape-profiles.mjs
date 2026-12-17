import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { makeSnapshot, parseRiotId } from './lib.mjs';
import { fetchFallback, firstAvailable, scrapeLeagueProfile } from './sources.mjs';

const profiles = JSON.parse(await readFile('profiles.json', 'utf8'));
if (!Array.isArray(profiles) || profiles.length === 0) {
  throw new Error('profiles.json must contain at least one profile.');
}
const accounts = profiles.map(profile => {
  if (!profile || typeof profile.slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(profile.slug)) {
    throw new Error(`Invalid profile slug: ${profile?.slug ?? '(missing)'}`);
  }
  const account = parseRiotId(profile.riotId);
  if (!account) throw new Error(`Invalid Riot ID in profiles.json: ${profile.riotId}`);
  return account;
});
if (new Set(profiles.map(profile => profile.slug)).size !== profiles.length) {
  throw new Error('Duplicate profile slug in profiles.json.');
}
const browser = await chromium.launch({ headless: true });

async function loadProfile(page, address) {
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await page.goto(address, { waitUntil: 'domcontentloaded', timeout: 60000 });
      if (response && response.status() >= 500) {
        throw new Error(`Challenges.lol returned HTTP ${response.status()}.`);
      }
      const recalculate = page.getByRole('button', { name: /^Recalculate$/i });
      try {
        await recalculate.waitFor({ state: 'visible', timeout: 5000 });
        await recalculate.click();
      } catch {
        // Some profile pages now calculate automatically and do not render this button.
      }
      await page.waitForFunction(() => {
        const total = [...document.querySelectorAll('dl dt')].find(label =>
          label.textContent.trim().toLowerCase() === 'points');
        const rawPoints = total?.nextElementSibling?.textContent.trim().replaceAll(',', '');
        const challengeRows = document.querySelectorAll('#profile-sections-panel a[href*="/challenge/"]');
        return /^\d+$/.test(rawPoints ?? '') && challengeRows.length >= 20;
      }, null, { timeout: 30000 });
      return;
    } catch (error) {
      lastError = error;
      if (attempt < 3) await page.waitForTimeout(attempt * 5000);
    }
  }
  throw new Error(`Unable to load profile after 3 attempts: ${lastError?.message ?? 'unknown error'}`, {
    cause: lastError
  });
}

function isTransientSourceError(error) {
  const messages = [];
  let current = error;
  for (let depth = 0; current && depth < 4; depth += 1) {
    if (typeof current.message === 'string') messages.push(current.message);
    current = current.cause;
  }
  return messages.some(message =>
    /Challenges\.lol returned HTTP 5\d\d\./u.test(message) ||
    /page\.goto: (?:Timeout \d+ms exceeded|net::ERR_|[\w-]+ timed out)/iu.test(message) ||
    /(?:ECONNRESET|ETIMEDOUT|EAI_AGAIN|socket hang up)/u.test(message)
  );
}

try {
  await mkdir('data/profiles', { recursive: true });
  for (const [index, profile] of profiles.entries()) {
    const account = accounts[index];
    const page = await browser.newPage({ locale: 'en-GB' });
    const address = `https://challenges.lol/user/${encodeURIComponent(account.gameName)}/${encodeURIComponent(account.tagLine)}`;
    try {
      const extracted = await firstAvailable([
        { name: 'challenges.lol', load: async () => {
          await loadProfile(page, address);
          return page.evaluate(() => {
        const total = [...document.querySelectorAll('dl dt')].find(label =>
          label.textContent.trim().toLowerCase() === 'points');
        const rawPoints = total?.nextElementSibling?.textContent.trim().replaceAll(',', '');
        if (!/^\d+$/.test(rawPoints ?? '')) throw new Error('Challenge points were not found.');
        const records = {};
        for (const card of document.querySelectorAll('#profile-sections-panel a[href*="/challenge/"]')) {
          const id = card.getAttribute('href')?.match(/\/challenge\/(\d+)/)?.[1];
          const text = card.innerText.trim().split('\n').at(-1);
          if (!id) continue;
          const next = text.match(/([\d.,]+[kmb]?)\s*\/\s*([\d.,]+[kmb]?)\s+to\s+(\w+)$/i);
          if (next) records[id] = { value: next[1], tier: next[3] };
          else if (/^(Master|Grandmaster|Challenger)\s*(?:\u00b7|\u00c2\u00b7)\s*top tier$/iu.test(text)) {
            records[id] = { value: '0', tier: text.split(/\u00c2?\u00b7/u)[0].trim(), capped: true };
          }
        }
        if (Object.keys(records).length < 20) throw new Error('Challenge rows were not found.');
        return { points: Number(rawPoints), records, tables: {} };
          });
        } },
        { name: 'challenges.gg', load: () => fetchFallback(account) },
        { name: 'leagueofchallenges.com', load: async () => {
          let previous;
          try { previous = JSON.parse(await readFile(`data/profiles/${profile.slug}.json`, 'utf8')); }
          catch (error) { if (error.code !== 'ENOENT') throw error; }
          return scrapeLeagueProfile(page, account, previous);
        } }
      ]);
      const output = makeSnapshot(account, extracted);
      if (!Number.isSafeInteger(output.points) || output.points < 0) {
        throw new Error(`Invalid challenge points for ${profile.label}.`);
      }
      if (Object.keys(output.records).length < 20) {
        throw new Error(`Snapshot for ${profile.label} contains too few challenge records.`);
      }
      await writeFile(`data/profiles/${profile.slug}.json`, JSON.stringify(output, null, 2) + '\n');
      console.log(`Updated ${profile.label} from ${output.source}: ${output.points} points, ${Object.keys(output.records).length} challenges`);
      if (output.pointsUpdatedAt) console.warn(`Total points retained from ${output.pointsUpdatedAt}; only challenge progress was refreshed.`);
    } catch (error) {
      const failures = error instanceof AggregateError ? error.errors : [error];
      if (failures.every(failure => isTransientSourceError(failure) ||
          /Challenges\.GG returned HTTP (?:5\d\d|429)\./u.test(failure.message) ||
          /League of Challenges returned HTTP (?:5\d\d|429)\./u.test(failure.message) ||
          ['TimeoutError', 'AbortError'].includes(failure.name) || failure.message === 'fetch failed')) {
        console.warn(`Skipped ${profile.label}: all sources are unavailable; keeping the existing snapshot.`);
        continue;
      }
      throw error;
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
