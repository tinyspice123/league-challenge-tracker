# Agent development guide

## Project goal

This is a static GitHub Pages dashboard for two fixed EUW League of Legends Riot IDs. GitHub Actions reads public Challenges.lol profiles in headless Chromium and commits JSON snapshots.

## Important files

- `index.html` — static dashboard and snapshot viewer.
- `profiles.json` — the only list of tracked Riot IDs.
- `scripts/scrape-profiles.mjs` — public profile scraper and snapshot writer.
- `scripts/lib.mjs` — pure parsing and normalization helpers.
- `tests/config.test.mjs` — fast unit tests.
- `.github/workflows/refresh-profiles.yml` — scheduled/manual refresh job.
- `data/profiles/` — generated output; do not hand-edit snapshots.

## Safe development loop

1. Do not add credentials or authentication flows; the scraper uses public pages.
2. Run `npm test` after every JavaScript or workflow change.
3. Use a fixture or mocked response for tests; never scrape live pages from unit tests.
4. Run `git diff --check` before committing.
5. Only refresh live data through the GitHub Action; do not scrape profiles from the browser.

## Data contract

Each `data/profiles/<slug>.json` file contains `updatedAt`, numeric `points`, and a `records` object keyed by challenge ID. Each record has a string `value` and optional `tier`. Changes to this contract must update both `scripts/lib.mjs` tests and the consumer in `index.html`.

## Product constraints

- Keep the site static and compatible with GitHub Pages.
- Do not add credentials, tokens, or generated secrets to the repository.
- The tracked profiles are intentionally fixed; change `profiles.json` and the matching tests together.
- Treat the source site's availability, HTML structure, and anti-bot behavior as expected operational constraints.
