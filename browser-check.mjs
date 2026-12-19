// Optional integration suite. No GitHub credentials or live requests.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || "playwright-core");
const browser = await chromium.launch({channel:process.env.CHROME_CHANNEL || "chrome"});
const app = new URL("index.html",import.meta.url).href;
try {
  const p = await browser.newPage();
  const errors = [];
  p.on("pageerror",e=>errors.push(e.message));
  p.setDefaultTimeout(4500);
  const base = Date.parse("2026-11-03T23:30:00Z");
  await p.clock.install({time:base});
  const requests = [];
  let failed = false;
  let gained = 0;
  const item = id => ({
    id,name:"repo"+id,full_name:"sample"+id+"/repo"+id,owner:{login:"sample"+id},
    stargazers_count:id===101 ? 150+gained : 130,language:id<=100?"HTML":"Rust",
    forks_count:id<=100?0:2,created_at:new Date(base-5*3600000).toISOString(),size:300,
    description:"Example <b>text</b>"
  });
  await p.route("https://**",r=>{
    const url = new URL(r.request().url());
    if (url.hostname !== "api.github.com") return r.abort();
    requests.push(url.searchParams);
    if (failed) return r.fulfill({status:503,json:{message:"Unavailable"}});
    const page = +url.searchParams.get("page");
    const items = Array.from({length:100},(_,i)=>item((page-1)*100+i+1));
    if (page===1) items[99]=items[0];
    if (page===2) items[99]=items[0];
    return r.fulfill({json:{items,total_count:300,incomplete_results:page===1}});
  });
  const status = p.locator("#status");
  const cards = p.locator(".card");
  const idle = () => p.waitForFunction(()=>!document.querySelector("#refreshBtn").disabled);
  await p.goto(app);
  await p.waitForSelector(".card:nth-child(30)");
  assert.equal(requests.length,2);
  assert.equal(requests[0].get("per_page"),"100");
  assert.equal(requests[0].get("q"),requests[1].get("q"));
  assert.match(await status.innerText(),/198 loaded.*partial/);
  assert.equal(await cards.count(),30);
  await p.click(".similar summary");
  await p.waitForSelector(".similar li");
  assert.equal(await p.locator(".similar li").count(),98);
  await p.click(".similar summary");
  await p.locator("#maxStars").fill("5");
  assert.ok(await p.isDisabled("#refreshBtn"));
  assert.match(await p.innerText("#notice"),/Max stars/);
  await p.locator("#maxStars").fill("500");
  await p.clock.fastForward(7200000);
  for (let i=0;i<3;i++) { await p.click("#moreBtn"); await idle(); }
  assert.equal(requests[2].get("q"),requests[0].get("q"));
  assert.equal(await cards.count(),120);
  const repo = cards.filter({hasText:"sample101/repo101"});
  await repo.getByText("☆ Save",{exact:true}).click();
  await repo.getByText("Mark read").click();
  await p.click('[data-view="unread"]');
  assert.equal(await repo.count(),0);
  await p.click('[data-view="saved"]');
  assert.equal(await cards.count(),1);
  assert.ok(await repo.getByText("Read",{exact:true}).isVisible());
  await p.click('[data-view="discover"]');
  await p.click("#options > summary");
  await p.fill("#presetName","Rust watch");
  await p.fill("#lang","Rust");
  await p.click("#savePreset");
  await p.fill("#lang","");
  await p.getByText("Token",{exact:true}).click();
  await p.fill("#token","example-token");
  assert.equal(await p.evaluate(()=>localStorage.getItem("ghr_token")),null);
  assert.equal(await p.evaluate(()=>sessionStorage.getItem("ghr_token")),"example-token");
  await p.check("#remember");
  assert.equal(await p.evaluate(()=>localStorage.getItem("ghr_token")),"example-token");
  assert.ok(!p.url().includes("example-token"));
  await p.click("#forget");
  assert.equal(await p.evaluate(()=>localStorage.getItem("ghr_token")),null);
  failed = true;
  await p.reload();
  await p.waitForSelector("#status.error");
  assert.match(await status.innerText(),/503.*Cached/);
  assert.equal(await cards.count(),30);
  await p.click('[data-view="saved"]');
  assert.equal(await repo.count(),1);
  assert.ok(await repo.getByText("Read",{exact:true}).isVisible());
  failed = false;
  gained = 30;
  await p.click("#refreshBtn");
  await p.waitForFunction(()=>document.querySelector("#status").textContent.includes("198 loaded") && !document.querySelector("#refreshBtn").disabled);
  await p.selectOption("#sort","momentum");
  assert.match(await cards.first().innerText(),/sample101.*|repo101/);
  assert.match(await cards.first().innerText(),/\+30 stars in 2.0h/);
  await repo.locator(".tools summary").click();
  await repo.getByText("Mute @sample101").click();
  assert.equal(await repo.count(),0);
  await p.click("#options > summary");
  await p.click("#manage");
  await p.click("#hiddenList button");
  assert.equal(await repo.count(),1);
  await p.selectOption("#presets","Rust watch");
  await idle();
  assert.match(requests.at(-1).get("q"),/language:"Rust"/);
  assert.ok(p.url().includes("lang=Rust"));
  await p.click('[data-mode="weekly"]');
  await idle();
  assert.match(requests.at(-1).get("q"),/stars:50..2000/);
  for (const width of [375,1200]) {
    await p.setViewportSize({width,height:850});
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await p.locator("#options > summary").click();
  await p.click('[data-view="unread"]');
  await p.evaluate(() => {
    const a = document.querySelector(".card a.name");
    a.addEventListener("click",e=>e.preventDefault());
    a.click();
  });
  assert.equal(await p.evaluate(()=>stores.read.size),2);
  await p.click('[data-view="discover"]');
  await p.uncheck("#fold");
  assert.ok(p.url().includes("fold=0"));
  assert.equal(await p.locator(".similar").count(),0);
  await p.addInitScript(()=>{
    for (const key of ["indexedDB","localStorage","sessionStorage"]) {
      Object.defineProperty(window,key,{get(){throw new Error("disabled")}});
    }
  });
  await p.reload();
  await p.waitForSelector(".card");
  assert.match(await p.innerText("#warning"),/storage unavailable/);
  await p.click("#themeBtn");
  assert.equal(await p.locator("html").getAttribute("data-theme"),"light");
  assert.deepEqual(errors,[]);
  console.log("gh-radar browser tests ok");
} finally {
  await browser.close();
}
