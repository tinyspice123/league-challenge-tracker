(async () => {
  const until = async (probe, message, ms = 13000) => {
    const deadline = Date.now() + ms;
    do {
      const value = probe();
      if (value) return value;
      await new Promise(resolve => setTimeout(resolve,150));
    } while (Date.now() < deadline);
    throw new Error(message);
  };
  const button = expression => [...document.querySelectorAll('button')].find(
    node => expression.test(node.textContent.trim()) && !node.disabled && node.getClientRects().length);
  const refresh = await until(() => button(/^Recalculate$/i),'The Recalculate button did not appear.');
  refresh.click();
  await until(() => button(/^Recalculate$/i) && /Counted just now/i.test(document.body.innerText),
    'Challenges.lol did not confirm a refresh.',17000);
  const filters = button(/^Filters/i);
  if (filters) {
    filters.click();
    for (const name of ['Hide completed','Hide capstones']) {
      const checkboxes = [...document.querySelectorAll('[role="checkbox"],input[type="checkbox"]')];
      const checkbox = checkboxes.find(node => {
        if (!node.getClientRects().length) return false;
        const label = node.getAttribute('aria-label') ||
          document.getElementById(node.getAttribute('aria-labelledby'))?.textContent ||
          node.closest('label')?.textContent || node.parentElement.textContent;
        return label.trim() === name;
      });
      if (checkbox?.checked || checkbox?.getAttribute('aria-checked') === 'true') checkbox.click();
    }
  }
  const cards = await until(() => {
    const found = document.querySelectorAll('#profile-sections-panel a[href*="/challenge/"]');
    return found.length >= 20 && found;
  },'The profile did not display enough challenge rows.');
  const total = [...document.querySelectorAll('dl dt')].find(label =>
    label.textContent.trim().toLowerCase() === 'points');
  const rawPoints = total?.nextElementSibling?.textContent.trim().replaceAll(',','');
  if (!/^\d+$/.test(rawPoints ?? '')) throw new Error('The profile did not display a point total.');
  const records = {};
  for (const card of cards) {
    const id = card.getAttribute('href').match(/\/challenge\/(\d+)/)?.[1];
    if (!id) continue;
    const text = card.innerText.trim().split('\n').at(-1);
    const next = text.match(/([\d.,]+[kmb]?)\s*\/\s*([\d.,]+[kmb]?)\s+to\s+(\w+)$/i);
    if (next) records[id] = {value:next[1],target:next[2],tier:next[3]};
    else if (/^(Master|Grandmaster|Challenger)\s*·\s*top tier$/i.test(text)) records[id] = {capped:true};
  }
  if (Object.keys(records).length < 20) throw new Error('The challenge counters could not be read.');
  const tables = {};
  for (const table of document.querySelectorAll('table')) {
    const title = table.querySelector('caption')?.textContent.trim();
    if (title !== 'Harmony' && title !== 'Globetrotter') continue;
    tables[title] = {};
    for (const row of table.querySelectorAll('tbody tr')) {
      const [name,counter] = row.querySelectorAll('td');
      const value = counter?.textContent.match(/^\s*([\d,]+)\s+of\s+\d/i)?.[1];
      if (name && value) tables[title][name.textContent.trim().replace(/[‘’]/g,"'")] = value;
    }
  }
  return {points:Number(rawPoints),records,tables,updatedAt:new Date().toISOString()};
})()
