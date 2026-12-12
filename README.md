# League Challenge Tracker

A GitHub Pages dashboard for two fixed League of Legends challenge profiles, refreshed by GitHub Actions.

## What it does

- Switch between `DahidDarling#Dahid` and `EmeraldDarling#Mirka`.
- Refresh both profiles through the scheduled GitHub Action or its manual **Run workflow** button.
- Keep refreshed JSON snapshots in the repository so GitHub Pages can serve them directly.
- Keep the original account's manual edits in browser storage and export/import them as JSON.

## GitHub Pages and Actions setup

Enable GitHub Pages using **GitHub Actions** in the repository's Pages settings. The deployment workflow publishes the repository on every push to `master`. The refresh workflow opens each public Challenges.lol profile in headless Chromium and writes snapshots to `data/profiles/`. No Riot API key or repository secret is required.

The refresh workflow runs every six hours and can also be started manually from the **Actions** tab. The Pages deployment runs after pushes to `master` and can also be started manually.

## Test before committing

Install Node.js 22 or newer, then run:

```powershell
npm install
npm test
git diff --check
```

The tests are offline and do not require a Riot key. The refresh workflow runs the same tests before scraping public pages.

## Use the dashboard

Choose either tracked profile from the selector. The dashboard loads its latest committed snapshot. To fetch newer data, run **Refresh challenge profiles** manually in GitHub Actions; after the Action commits, reload the Pages site.

## Repository layout

- `index.html` — static dashboard, profile selector, challenge tables, and local persistence.
- `profiles.json` — the fixed Riot IDs tracked by the workflow.
- `scripts/scrape-profiles.mjs` — public profile browser scraper.
- `scripts/lib.mjs` — pure parsing and snapshot normalization helpers.
- `.github/workflows/refresh-profiles.yml` — scheduled and manual refresh job.
- `data/profiles/` — generated snapshots served by GitHub Pages.
- `AGENTS.md` — development rules for humans and AI coding agents.

## Limitations

- Profiles must be public and available on Challenges.lol.
- Data is only as current as the last successful workflow run.
- The scraper depends on the public Challenges.lol page structure and may need updates if that site's UI changes.
