// Run only through the Action's optional inspection mode; never writes snapshots.
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { parseRiotId } from './lib.mjs';

const profile = JSON.parse(await readFile('profiles.json', 'utf8'))[0];
const account = parseRiotId(profile.riotId);
const browser = await chromium.launch({ headless: true });
try {
  const url = `https://challenges.darkintaqt.com/api/edge/user/euw1/${encodeURIComponent(profile.riotId)}`;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(45000) });
    console.log('DarkIntaqt active API HTTP', response.status);
    const data = await response.json();
    console.log('DarkIntaqt shape', JSON.stringify({
      keys: Object.keys(data), name: data.name, region: data.region, points: data.points,
      challenges: data.challenges?.slice(0, 3), timestamp: data.timestamp
    }));
  } catch (error) { console.log('DarkIntaqt inspection:', error.message); }
  const page = await browser.newPage({ locale: 'en-GB' });
  try {
    const response = await page.goto(
      `https://leagueofchallenges.com/search.php?name=${encodeURIComponent(account.gameName + '#' + account.tagLine)}&region=EUW`,
      { waitUntil: 'domcontentloaded', timeout: 60000 }
    );
    console.log('League of Challenges HTTP', response?.status(), 'URL', page.url());
    console.log('League of Challenges text', (await page.locator('body').innerText()).slice(0, 5000));
    console.log('League of Challenges markup', await page.locator('body').evaluate(body =>
      JSON.stringify([...body.querySelectorAll('table, [data-id], [data-challenge-id], script[src]')]
        .slice(0, 10).map(element => element.outerHTML.slice(0, 5000)))));
  } catch (error) { console.log('League of Challenges inspection:', error.message); }
  await page.close();
} finally {
  await browser.close();
}
