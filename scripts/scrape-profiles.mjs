import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { makeSnapshot, parseRiotId } from './lib.mjs';

const profiles = JSON.parse(await readFile('profiles.json', 'utf8'));
if (!Array.isArray(profiles) || profiles.length === 0) {
  throw new Error('profiles.json must contain at least one profile.');
}
const browser = await chromium.launch({ headless: true });

try {
  await mkdir('data/profiles', { recursive: true });
  for (const profile of profiles) {
    const account = parseRiotId(profile.riotId);
    if (!account) throw new Error(`Invalid Riot ID in profiles.json: ${profile.riotId}`);
    const page = await browser.newPage();
    const address = `https://challenges.lol/user/${encodeURIComponent(account.gameName)}/${encodeURIComponent(account.tagLine)}`;
    try {
      await page.goto(address, { waitUntil: 'domcontentloaded', timeout: 60000 });
      const recalculate = page.getByRole('button', { name: /^Recalculate$/i });
      await recalculate.waitFor({ state: 'visible', timeout: 20000 });
      await recalculate.click();
      await page.getByText(/Counted just now/i).waitFor({ state: 'visible', timeout: 30000 });
      const extracted = await page.evaluate(() => {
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
          else if (/^(Master|Grandmaster|Challenger)\s*[·Â·]\s*top tier$/i.test(text)) {
            records[id] = { value: '0', tier: text.split(/[·Â·]/)[0].trim(), capped: true };
          }
        }
        if (Object.keys(records).length < 20) throw new Error('Challenge rows were not found.');
        return { points: Number(rawPoints), records, tables: {} };
      });
      const output = makeSnapshot(account, extracted);
      if (!Number.isSafeInteger(output.points) || output.points < 0) {
        throw new Error(`Invalid challenge points for ${profile.label}.`);
      }
      if (Object.keys(output.records).length < 20) {
        throw new Error(`Snapshot for ${profile.label} contains too few challenge records.`);
      }
      await writeFile(`data/profiles/${profile.slug}.json`, JSON.stringify(output, null, 2) + '\n');
      console.log(`Updated ${profile.label}: ${output.points} points, ${Object.keys(output.records).length} challenges`);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
