# League Challenge Tracker

A GitHub Pages dashboard for two fixed League of Legends challenge profiles, refreshed by GitHub Actions.

## What it does

- Switch between `DahidDarling#Dahid` and `EmeraldDarling#Mirka`.
- Refresh both profiles through the scheduled GitHub Action or its manual **Run workflow** button.
- Keep refreshed JSON snapshots in the repository so GitHub Pages can serve them directly.
- Keep the original account's manual edits in browser storage and export/import them as JSON.

## GitHub Pages and Actions setup

Enable GitHub Pages using **GitHub Actions** in the repository's Pages settings. The deployment workflow publishes the repository on every push to `master`. The refresh workflow opens each public Challenges.lol profile in headless Chromium and writes snapshots to `data/profiles/`. No Riot API key or repository secret is required.

The refresh workflow runs every six hours and can also be started manually from the **Actions** tab. For each profile it tries Challenges.lol first, then the public Challenges.GG endpoint described by DarkIntaqt's newer frontend source. If both fail, it opens the public EUW profile on League of Challenges. No credentials are needed. Responses must match the requested Riot ID and contain at least 20 valid challenge records. Snapshots identify the source used; the dashboard shows that source and links to its profile.

League of Challenges is a limited fallback: it exposes progress but no verified total-points field, and completed cards use generic progress bars. It retains the existing numeric `points` and records their original verification time in optional `pointsUpdatedAt`; repeated limited refreshes preserve that date. Completed cards use a tier label such as `Master+` or `Gold+` with `capped: true`, rather than treating a generic 100/100 bar as an exact count. The dashboard uses that tier's minimum threshold and explicitly labels both limitations. A profile without a valid previous total cannot use this limited fallback.

If all services have a temporary outage, the existing snapshot and timestamp are kept. Invalid responses remain visible as workflow failures if no source succeeds. A successful workflow can therefore mean fresh data, limited progress with retained total points, or safely retained old data; check the per-profile log lines. The Pages deployment also runs after successful refresh workflows.

For source troubleshooting, the manual Action has an optional `inspect_sources` mode. It checks public alternative sources and logs their response structure without writing snapshots. Normal scheduled refreshes do not run those diagnostics. The active DarkIntaqt site and Challenges.GG are distinct deployments; homepage availability alone does not establish profile API availability.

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

- Profiles must be public and available on at least one supported source.
- Data is only as current as the last successful workflow run.
- The sources depend on public Challenges.lol markup and the public Challenges.GG response format; either may change. The fallback endpoint is confirmed from the tracker frontend source at https://github.com/DarkIntaqt/challenges/blob/main/app/utils/endpoints/getChallenges.ts.
