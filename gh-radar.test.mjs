import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
const pureStart = html.indexOf("/* @ghradar-pure */");
const pureEnd = html.indexOf("/* @ghradar-pure-end */");
assert.ok(pureStart !== -1 && pureEnd > pureStart, "pure logic block missing");

const scriptStart = html.indexOf("<script>");
const scriptEnd = html.indexOf("</script>");
assert.ok(scriptStart !== -1 && scriptEnd > scriptStart, "app script missing");
new vm.Script(html.slice(scriptStart + "<script>".length, scriptEnd));

const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(html.slice(pureStart, pureEnd), sandbox, { filename: "index.html" });
const GHRadar = sandbox.GHRadar;
assert.equal(typeof GHRadar.reduce, "function");

const PER = 30;
const CAP = 1000;

function start(state, query, fresh) {
  return GHRadar.reduce(state, {
    type: "start",
    fresh: fresh,
    query: query,
    mode: query.includes("weekly") ? "weekly" : "daily",
    since: "2026-11-01",
    perPage: PER,
    maxResults: CAP,
  });
}

function succeed(state, request, items, totalCount) {
  if (GHRadar.ignoreResponse(request.id, state.latestId)) {
    return { state: state, effect: { type: "none" }, applied: false };
  }
  const reduced = GHRadar.reduce(state, {
    type: "success",
    requestId: request.id,
    fresh: request.fresh,
    query: request.query,
    mode: request.mode,
    since: request.since,
    page: request.page,
    seenIds: request.seenIds,
    perPage: request.perPage,
    maxResults: request.maxResults,
    items: items,
    totalCount: totalCount,
  });
  return { state: reduced.state, effect: reduced.effect, applied: true };
}

function fail(state, request, message, errorName) {
  if (GHRadar.ignoreResponse(request.id, state.latestId, errorName)) {
    return { state: state, effect: { type: "none" }, applied: false };
  }
  const reduced = GHRadar.reduce(state, {
    type: "failure",
    requestId: request.id,
    errorName: errorName,
    message: message,
  });
  return { state: reduced.state, effect: reduced.effect, applied: true };
}

function paint(grid, effect) {
  if (!effect || effect.type === "none" || effect.type === "error") return grid.slice();
  let next = grid;
  if (effect.type === "clear" || effect.type === "replace") next = [];
  if (effect.type === "replace" || effect.type === "append") {
    next = next.concat(effect.items.map(item => item.id));
  }
  return next;
}

const repo = (id) => ({ id: id, full_name: "o/" + id });

assert.equal(GHRadar.ignoreResponse(1, 1), false);
assert.equal(GHRadar.ignoreResponse(1, 2), true);
assert.equal(GHRadar.ignoreResponse(2, 2, "AbortError"), true);
assert.equal(GHRadar.ignoreResponse(2, 2, "TypeError"), false);

{
  const seenIds = [1];
  const page = GHRadar.applySearchPage({
    items: [repo(1), repo(2), null, repo(2)],
    totalCount: 2,
    seenIds: seenIds,
    page: 1,
    perPage: PER,
    maxResults: CAP,
    mode: "daily",
    since: "2026-11-01",
  });
  assert.deepEqual(Array.from(seenIds), [1], "seen ids are not mutated");
  assert.deepEqual(Array.from(page.freshItems, item => item.id), [2]);
  assert.equal(page.showMore, false);
  assert.match(page.status, /^Showing 2 of /);
  assert.match(page.status, /End of results\.$/);
}

{
  const capped = GHRadar.applySearchPage({
    items: [repo(9)],
    totalCount: 5000,
    seenIds: [],
    page: 34,
    perPage: PER,
    maxResults: CAP,
    mode: "weekly",
    since: "2026-10-27",
  });
  assert.equal(capped.showMore, false);
  assert.equal(capped.nextPage, 34);
  const more = GHRadar.applySearchPage({
    items: [repo(9)],
    totalCount: 5000,
    seenIds: [],
    page: 33,
    perPage: PER,
    maxResults: CAP,
    mode: "weekly",
    since: "2026-10-27",
  });
  assert.equal(more.showMore, true);
  assert.equal(more.nextPage, 34);
}

{
  const empty = GHRadar.applySearchPage({
    items: [],
    totalCount: 0,
    seenIds: [],
    page: 1,
    perPage: PER,
    maxResults: CAP,
    mode: "daily",
    since: "2026-11-02",
  });
  assert.equal(empty.showMore, false);
  assert.equal(empty.status, "No projects matched. Try lowering Min stars, raising the cap, or switching to Weekly.");
}

const now = Date.UTC(2026, 10, 3, 12, 0, 0);

{
  const msg = GHRadar.githubErrorMessage({
    status: 403,
    remaining: "0",
    reset: String(Math.floor(now / 1000) + 30),
    bodyMessage: "API rate limit exceeded for 203.0.113.4.",
    hasToken: false,
    now: now,
  });
  assert.match(msg, /GitHub rate limit reached/);
  assert.match(msg, /about 30s/);
  assert.match(msg, /10 requests per minute/);
  assert.doesNotMatch(msg, /203\.0\.113\.4/);
}

{
  const msg = GHRadar.githubErrorMessage({
    status: 429,
    retryAfter: "90",
    reset: String(Math.floor(now / 1000) + 3600),
    bodyMessage: "You have exceeded a secondary rate limit.",
    hasToken: true,
    now: now,
  });
  assert.match(msg, /about 2 minutes/);
  assert.match(msg, /token is in use/);
  assert.doesNotMatch(msg, /about 60 minutes|about 1 hour/);
}

{
  const msg = GHRadar.githubErrorMessage({
    status: 403,
    remaining: "0",
    reset: String(Math.floor(now / 1000) - 5),
    retryAfter: new Date(now + 45000).toUTCString(),
    hasToken: false,
    now: now,
  });
  assert.match(msg, /about 45s/);
}

{
  const msg = GHRadar.githubErrorMessage({
    status: 429,
    reset: "nope",
    hasToken: false,
    now: now,
  });
  assert.match(msg, /Wait a moment and try again/);
  assert.doesNotMatch(msg, /NaN/);
}

{
  const msg = GHRadar.githubErrorMessage({
    status: 403,
    remaining: "0",
    reset: String(Math.floor(now / 1000) - 10),
    hasToken: false,
    now: now,
  });
  assert.match(msg, /Try again now/);
}

{
  const msg = GHRadar.githubErrorMessage({
    status: 403,
    remaining: "",
    bodyMessage: "Resource not accessible by integration",
    statusText: "Forbidden",
    now: now,
  });
  assert.match(msg, /GitHub refused the request \(403: Resource not accessible by integration\)/);
  assert.doesNotMatch(msg, /rate limit/i);
}

assert.match(
  GHRadar.githubErrorMessage({ status: 401, bodyMessage: "Bad credentials", now: now }),
  /rejected the token \(401: Bad credentials\)/
);
assert.match(
  GHRadar.githubErrorMessage({ status: 422, bodyMessage: "Validation Failed", now: now }),
  /could not run that search \(422: Validation Failed\)/
);
assert.equal(
  GHRadar.githubErrorMessage({ status: 500, statusText: "Internal Server Error", now: now }),
  "GitHub API error 500: Internal Server Error"
);
assert.equal(GHRadar.githubErrorMessage({ status: 200, now: now }), null);
assert.match(
  GHRadar.githubErrorMessage({ status: 0, now: now }),
  /Could not reach GitHub/
);

assert.match(GHRadar.clientErrorMessage({ name: "TypeError", message: "Failed to fetch" }), /Could not reach GitHub/);
assert.match(GHRadar.clientErrorMessage({ name: "TypeError", message: "Load failed" }), /Could not reach GitHub/);
assert.match(
  GHRadar.clientErrorMessage({ name: "TypeError", message: "NetworkError when attempting to fetch resource." }),
  /Could not reach GitHub/
);
assert.match(GHRadar.clientErrorMessage({ name: "SyntaxError", message: "Unexpected token" }), /unreadable response/);
assert.equal(GHRadar.clientErrorMessage({ name: "AbortError", message: "The user aborted a request." }), "");
assert.match(GHRadar.clientErrorMessage(null), /Try Refresh/);

{
  let state = GHRadar.initialState();
  let grid = [];
  const first = start(state, "created:>=2026-11-02 stars:10..500", true);
  assert.equal(first.effect.type, "none");
  assert.equal(first.state.busy, true);
  assert.match(first.state.status, /Searching/);
  assert.deepEqual(Array.from(first.state.seenIds), []);
  state = first.state;
  grid = paint(grid, first.effect);

  const painted = succeed(state, first.request, [repo(1), repo(2)], 40);
  assert.equal(painted.applied, true);
  assert.equal(painted.effect.type, "replace");
  state = painted.state;
  grid = paint(grid, painted.effect);
  assert.deepEqual(grid, [1, 2]);
  assert.equal(state.busy, false);
  assert.equal(state.showMore, true);
  assert.equal(state.page, 2);

  const more = start(state, first.request.query, false);
  assert.equal(more.effect.type, "none");
  assert.match(more.state.status, /Loading more/);
  state = more.state;

  const again = start(state, "created:>=2026-10-27 stars:50..2000 weekly", true);
  assert.equal(again.effect.type, "none");
  assert.notEqual(again.request.id, more.request.id);
  assert.deepEqual(Array.from(again.state.seenIds), [1, 2], "a new filter must not drop the visible list before it succeeds");
  state = again.state;
  grid = paint(grid, again.effect);
  assert.deepEqual(grid, [1, 2]);
  assert.equal(state.busy, true);
  assert.equal(GHRadar.listMatchesQuery(state, again.request.query), false);
  assert.equal(GHRadar.listMatchesQuery(state, first.request.query), true);

  const staleMore = succeed(state, more.request, [repo(3)], 40);
  assert.equal(staleMore.applied, false);
  assert.equal(staleMore.state, state);
  grid = paint(grid, staleMore.effect);
  assert.deepEqual(grid, [1, 2], "stale load-more must not append onto the visible list");

  const staleLimit = fail(
    state,
    first.request,
    GHRadar.githubErrorMessage({
      status: 403,
      remaining: "0",
      reset: String(Math.floor(now / 1000) + 30),
      hasToken: false,
      now: now,
    })
  );
  assert.equal(staleLimit.applied, false);
  assert.equal(state.status, again.state.status);
  assert.equal(state.busy, true);
  assert.equal(state.error, false);

  const aborted = fail(state, more.request, "The user aborted a request.", "AbortError");
  assert.equal(aborted.applied, false);
  assert.equal(state.busy, true);

  const weekly = succeed(state, again.request, [repo(8)], 80);
  assert.equal(weekly.applied, true);
  state = weekly.state;
  grid = paint(grid, weekly.effect);
  assert.deepEqual(grid, [8]);
  assert.equal(state.busy, false);
  assert.equal(state.error, false);
  assert.equal(state.showMore, true);
  assert.match(state.status, /Showing 1 of/);
  assert.match(state.status, /weekly/);
  assert.equal(GHRadar.listMatchesQuery(state, again.request.query), true);

  const retry = start(state, again.request.query, true);
  assert.equal(retry.effect.type, "none", "same query must not blank the grid up front");
  const beforeIds = state.seenIds.slice();
  state = retry.state;
  assert.deepEqual(Array.from(state.seenIds), Array.from(beforeIds));

  const limited = fail(
    state,
    retry.request,
    GHRadar.githubErrorMessage({
      status: 429,
      retryAfter: "12",
      hasToken: false,
      now: now,
    })
  );
  assert.equal(limited.applied, true);
  state = limited.state;
  assert.equal(state.busy, false);
  assert.equal(state.error, true);
  assert.match(state.status, /GitHub rate limit reached/);
  assert.match(state.status, /about 12s/);
  assert.deepEqual(Array.from(state.seenIds), Array.from(beforeIds), "failed refresh keeps the visible list");
  assert.deepEqual(paint(grid, limited.effect), grid);

  const http = start(state, again.request.query + " language:rust", true);
  state = http.state;
  grid = paint(grid, http.effect);
  assert.deepEqual(grid, [8], "HTTP failure must not be preceded by a blank grid");
  assert.equal(GHRadar.listMatchesQuery(state, http.request.query), false);
  const server = fail(state, http.request, GHRadar.githubErrorMessage({
    status: 503,
    bodyMessage: "Service Unavailable",
    now: now,
  }));
  state = server.state;
  assert.equal(state.busy, false);
  assert.equal(state.error, true);
  assert.equal(state.status, "GitHub API error 503: Service Unavailable");
  assert.deepEqual(Array.from(state.seenIds), Array.from(beforeIds));
  assert.deepEqual(paint(grid, server.effect), [8]);
  assert.equal(GHRadar.listMatchesQuery(state, http.request.query), false);
}

assert.match(html, /THEME_KEY = "ghr_theme"/);
assert.doesNotMatch(html, /ghp_[A-Za-z0-9]{8,}/);

const daily = {mode:"daily",min:"10",max:"500",lang:"C++"};
assert.equal(GHRadar.validate(daily),"");
for (const min of ["-1","1.5","1e4","NaN","501"]) assert.ok(GHRadar.validate({...daily,min}));
assert.ok(GHRadar.validate({...daily,lang:'C" foo'}));
assert.equal(GHRadar.searchWindow(daily,now).query,
  'is:public created:2026-11-02T12:00:00+00:00..2026-11-03T12:00:00+00:00 stars:10..500 language:"C++"');
assert.equal(GHRadar.searchWindow({...daily,mode:"weekly",max:"",lang:""},now).query,
  'is:public created:2026-10-27T12:00:00+00:00..2026-11-03T12:00:00+00:00 stars:>=10');

const hour = 3600000;
const points = GHRadar.record([],now,10);
assert.equal(GHRadar.growth(points,now),null);
assert.equal(GHRadar.growth(GHRadar.record(points,now+hour-1,20),now+hour-1),null);
const recent = GHRadar.record(points,now+2*hour,24);
assert.equal(GHRadar.growth(recent,now+2*hour).rate,7);
assert.equal(GHRadar.growth(recent,now+hour),null);
assert.equal(GHRadar.growth(GHRadar.record(points,now+hour,9),now+hour).delta,-1);
assert.equal(GHRadar.record(points,now+25*hour,20).length,1);
let samples = [];
for (let i=0; i<=1440; i++) samples = GHRadar.record(samples,now+i*60000,i);
assert.ok(samples.length <= 98);
assert.equal(GHRadar.growth(samples,now+24*hour).delta,1440);
assert.equal(GHRadar.rising({created_at:new Date(now-hour),stargazers_count:90},now),30);
assert.equal(GHRadar.rising({created_at:new Date(now-6*hour),stargazers_count:90},now),15);
const candidates = [
  {id:1,speed:1,stargazers_count:50,change:{rate:-1}},
  {id:2,speed:10,stargazers_count:25,change:null},
  {id:3,speed:5,stargazers_count:10,change:{rate:2}}
];
for (const [sort,order] of [["rising",[2,3,1]],["popular",[1,2,3]],["momentum",[3,1,2]]]) {
  assert.deepEqual(Array.from(GHRadar.rank(candidates,sort),r=>r.id),order);
}
const group = Array.from({length:8},(_,i)=>({id:i,language:"HTML",size:300+i,stargazers_count:130+i%3,forks_count:0}));
assert.equal(GHRadar.cluster(group.slice(0,7)).length,7);
const mixed = [...group,...[{forks_count:1},{size:700},{language:"Rust"},{stargazers_count:100}].map((patch,i)=>({...group[0],...patch,id:i+8}))];
const folded = GHRadar.cluster(mixed);
assert.equal(folded.length,5);
assert.equal(folded[0].repo.id,0);
assert.equal(folded[0].others.length,7);
assert.equal(new Set(folded.flatMap(row=>[row.repo,...row.others]).map(r=>r.id)).size,mixed.length);
console.log("gh-radar tests ok");
