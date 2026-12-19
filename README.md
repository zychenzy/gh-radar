# GH Radar 1.2

Discover public GitHub repositories created in the last 24 hours or 7 days. The app uses a single HTML file with no build or backend. Search results come from GitHub and each browser keeps its own library.

Open `index.html` directly. For a stable browser origin, or if the browser restricts local files, run this command in the project folder and open [localhost](http://localhost:8000).

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

## Searching

- **Daily** starts with 10–500 stars. **Weekly** starts with 50–2,000. Switching windows resets both thresholds. Clear Max for an open upper bound. Optionally enter one language such as Rust or C++.
- **Refresh** or Enter applies the fields and fixes both UTC timestamps for the search. Paging reuses those timestamps. Star counts and GitHub's ordering can still change while paging.
- GitHub returns up to 100 repositories per request in descending star order. GH Radar removes duplicate IDs, filters and ranks the loaded set, then displays 30 cards at a time. When a batch falls short, it can request one extra page automatically. **Load more** reveals more cards or fetches more candidates. Rankings can shift as new candidates arrive. The [Search API](https://docs.github.com/en/rest/search/search) exposes at most 1,000 matches and may report partial results.
- **Filters & presets** lets you include zero-size, archived and `.github` repositories. These are hidden by default. Save a named preset to reuse search fields, grouping, exclusions and sort order. Saving under an existing name updates that preset. After applying a search, copy the address to share its configuration. The URL fragment excludes tokens, library data and exact timestamps.
- **Group similar** collapses groups of eight or more zero-fork projects with the same primary language. Projects must have at least 95% of the group's highest star count and between half and twice the anchor's size. The highest-ranked member represents the group. Expand the group or turn off grouping to see the rest. This is a browsing heuristic that can group unrelated projects.

## Rankings

| Mode | Computation |
| --- | --- |
| Rising (default) | Total stars divided by hours since creation at observation, with a minimum denominator of 3 hours. This estimates lifetime speed. |
| Popular | Total stars, descending. |
| Momentum | Net change in stars per hour between the latest observation and the earliest retained observation within 24 hours. Requires at least an hour between samples. Projects without enough data appear last. |

Each successful network page records one local observation per unique project on that page. Refresh or revisit after at least an hour to see observed changes for projects that appear again. Frequent observations are coalesced at roughly 15-minute intervals. Cached pages and sorting do not create samples. Nothing polls in the background. These rankings cover loaded candidates and do not check GitHub Trending membership.

## Personal library

- Opening a project marks it read. Toggle **Mark read** or **Read** manually and use **Unread** to see what's left.
- **Save** keeps a project in **Saved** across searches, including after it ages out of the window. Saved cards show the latest data seen in searches. Unsave a card by clicking **★ Saved**.
- **Hide** can hide a repository or mute an owner in discovery. Restore either under **Filters & presets**. These exclusions do not erase saved projects.
- IndexedDB stores the library, presets, observations and the first two pages of the last successful search. On startup, matching cached results appear while a new search runs. A failed refresh keeps the visible results. Local storage holds theme and filter preferences. Clearing site data clears this information. Different origins or profiles have separate data.
- The optional GitHub token is sent only to GitHub's search endpoint. By default it stays in session storage. Previous automatically saved tokens move to the current session on first use. Choose **Remember on this device** to persist a token in local storage or **Clear token** to remove it. Use a token with minimal access. A token can increase the search quota but requests are still rate limited.

## Tests

Run the dependency-free logic suite with Node.js 18 or later.

```sh
node --test gh-radar.test.mjs
```

The optional browser suite uses Chrome and Playwright Core with simulated GitHub responses, a temporary browser profile and a controllable clock. Set `PLAYWRIGHT_CORE` to an installed module's absolute path or install it locally for testing.

```sh
npm install --no-save --no-package-lock playwright-core
node browser-check.mjs
```
