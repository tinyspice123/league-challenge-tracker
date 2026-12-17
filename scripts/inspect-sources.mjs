// Run only through the Action's optional inspection mode; never writes snapshots.
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { parseRiotId } from './lib.mjs';

const profile = JSON.parse(await readFile('profiles.json', 'utf8'))[0];
const account = parseRiotId(profile.riotId);
const browser = await chromium.launch({ headless: true });
try {
  const url = `https://challenges.darkintaqt.com/api/edge/user/euw1/${encodeURIComponent(account.gameName + '-' + account.tagLine)}`;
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
    console.log('Profile structure', await page.evaluate(() => JSON.stringify({
      headings: [...document.querySelectorAll('h1,h2')].map(element => element.parentElement.outerHTML.slice(0, 5000)),
      cards: [...document.querySelectorAll('a[href*="challenge.php"]')].slice(0, 4)
        .map(element => element.parentElement.outerHTML.slice(0, 6000)),
      scripts: [...document.querySelectorAll('script:not([src])')]
        .map(element => element.textContent).filter(text => /points|challenge|tooltip/i.test(text)).map(text => text.slice(0, 15000)),
      pointMarkup: document.body.innerHTML.match(/.{0,150}(?:total|crystal|points|Maxed).{0,180}/gi)?.slice(0, 25),
      maxed: [...document.querySelectorAll('.challenge-card')].find(card => card.textContent.includes('Maxed'))?.outerHTML
    })));
  } catch (error) { console.log('League of Challenges inspection:', error.message); }
  try {
    page.on('response', async response => {
      if (response.url().includes('/api/edge/user/')) {
        try {
          const data = await response.json();
          console.log('Browser API', response.status(), JSON.stringify({
            keys: Object.keys(data), name: data.name, region: data.region, points: data.points,
            challenges: data.challenges?.slice(0, 3)
          }));
        } catch { console.log('Browser API', response.status()); }
      }
    });
    await page.goto(`https://challenges.darkintaqt.com/euw/${encodeURIComponent(account.gameName)}-${encodeURIComponent(account.tagLine)}`,
      { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(10000);
    console.log('DarkIntaqt browser text', (await page.locator('body').innerText()).slice(0, 3000));
  } catch (error) { console.log('DarkIntaqt browser inspection:', error.message); }
  await page.close();
} finally {
  await browser.close();
}
