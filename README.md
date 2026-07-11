# GH Radar

A single-file web app that surfaces rising GitHub projects that have not yet hit the front-page trending list.

## What it does
Finds repos **created inside a time window** that already cleared a **star threshold band**. New repo plus
real stars in a few days is a strong "rising" signal, and the max-stars cap keeps results below the
already-famous trending repos. There is no ranking: every card simply passed the threshold.

## Run it
Just open `index.html` in a browser. No build, no backend.

If your browser blocks `file://` requests, serve it locally:

```sh
cd gh-radar && python3 -m http.server 8000
# then open http://localhost:8000
```

## Controls
- **Window**: Daily (created in last 1 day) or Weekly (last 7 days).
- **Min / Max stars**: the threshold band. Max cap is what excludes already-trending repos.
- **Language**: optional filter (e.g. `rust`, `python`).
- **Refresh**: re-pull a fresh first page with current filters.
- **Load more**: append the next page of results.
- **Theme**: app bar toggle cycles System → Light → Dark (Material Design 3). Preference is stored in localStorage.
- **GitHub token**: optional (expand the panel). Only raises the API rate limit (10/min anonymous, higher with a token).
  Stored in your browser's localStorage, never sent anywhere except GitHub.

## How "trending" is measured
GitHub has no public "stars gained in window" query, so this uses the reliable proxy:
`created:>=DATE stars:MIN..MAX sort:stars` via the GitHub Search API. The Search API caps results at the
first 1000 matches, so Load more stops there.

## Defaults
- Daily: min 10, max 500 stars.
- Weekly: min 50, max 2000 stars.

All tunable in the UI.
