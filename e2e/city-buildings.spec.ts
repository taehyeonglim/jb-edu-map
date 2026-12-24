import { BUILDINGS, buildingsAnswer, openPanel, openMapSettings, test, expect } from "./fixtures";
import type { WebMercatorViewport } from "@deck.gl/core";
import type { Page } from "@playwright/test";

async function move(page: Page, zoom: number, lng = 127.148, lat = 35.824) {
  await page.evaluate(({ zoom, lng, lat }) => {
    const deck = window.__jbmap!.deck;
    const old = deck.getViewports()[0] as WebMercatorViewport;
    (deck as unknown as { _onViewStateChange: (args: unknown) => void })._onViewStateChange({ viewId: old.id, interactionState: {}, viewState: { longitude: lng, latitude: lat, zoom, pitch: old.pitch, bearing: 0, minZoom: 7.5, maxZoom: 18, transitionDuration: 0 } });
  }, { zoom, lng, lat });
}

test("city tiles are gated, reused, non-pickable and recover from failures", async ({ page }) => {
  test.setTimeout(90000);
  let requests = 0;
  let fail = false;
  await page.route(BUILDINGS, async (route) => {
    requests++;
    if (fail) return route.fulfill({status:502});
    await route.fulfill(buildingsAnswer(route.request().url(),[{
      type:"Feature",id:"demo",properties:{height:"18",grnd_flr:"6"},
      geometry:{type:"Polygon",coordinates:[[[127.147,35.823],[127.148,35.823],[127.148,35.824],[127.147,35.824],[127.147,35.823]]]},
    }]));
  });
  await page.goto("/?scene=city&world=0");
  await openPanel(page);
  await openMapSettings(page);
  await expect(page.locator("#school-map")).toHaveAttribute("data-map-ready","true");
  await expect(page.getByText("건물은 더 확대하면 표시됩니다")).toBeVisible();
  expect(requests).toBe(0);
  await move(page,15.4);
  await page.waitForTimeout(300);
  expect(requests).toBe(0);
  await move(page,16);
  await expect.poll(() => requests).toBeGreaterThan(0);
  await expect(page.getByText(/건물 조회:/)).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__jbmap!.deck.props.layers?.flat().filter(Boolean).some((l) => l && 'id' in l && String(l.id).startsWith("buildings-")))).toBe(true);
  const camera = await page.evaluate(() => {const v=window.__jbmap!.deck.getViewports()[0] as WebMercatorViewport;return [v.longitude,v.latitude,v.zoom];});
  await page.getByRole("radio",{name:"평면 지도"}).click();
  await expect(page).toHaveURL(/scene=flat/);
  await expect.poll(() => page.evaluate(() => (window.__jbmap!.deck.getViewports()[0] as WebMercatorViewport).pitch)).toBe(0);
  // The layer goes with the next picture, which a slow computer takes long to draw. Until then it may still ask.
  await expect.poll(() => page.evaluate(() => (window.__jbmap!.deck as unknown as {layerManager:{getLayers:()=>{id:string}[]}}).layerManager.getLayers().filter(l=>l.id.startsWith("buildings-")).length)).toBe(0);
  const flatRequests=requests;
  await move(page,17,127.15);
  await page.waitForTimeout(300);
  expect(requests).toBe(flatRequests);
  await page.getByRole("radio",{name:"입체 지도"}).click();
  await expect.poll(() => page.evaluate(() => (window.__jbmap!.deck.getViewports()[0] as WebMercatorViewport).pitch)).toBe(45);
  await move(page,camera[2],camera[0],camera[1]);
  await page.waitForTimeout(600);
  await expect.poll(() => page.evaluate(() => window.__jbmap!.deck.props.layers?.flat().every((l) => !l || !("id" in l) || !String(l.id).startsWith("buildings-") || ("isLoaded" in l && l.isLoaded)))).toBe(true);
  const loaded=requests;
  await page.getByRole("button",{name:"학교명",exact:true}).click();
  await page.waitForTimeout(300);
  expect(requests).toBe(loaded);
  await page.getByRole("tab", {name:"교육문제",exact:true}).click();
  await page.getByRole("button", {name:/학생이 줄어드는 지역의 학교는 어떤 상황인가/}).click();
  await expect.poll(() => page.evaluate(() => {
    const deck = window.__jbmap!.deck as unknown as {layerManager:{getLayers:()=>{id:string,props:{getFillColor?:number[]}}[]}};
    const volumes = deck.layerManager.getLayers().filter(l=>l.id.endsWith("-volume"));
    return volumes.length > 0 && volumes.every(l=>l.props.getFillColor?.[3]===76);
  })).toBe(true);
  expect(requests).toBe(loaded);
  await page.getByRole("tab", {name:"학교 탐색",exact:true}).click();
  await expect.poll(() => page.evaluate(() => {
    const deck = window.__jbmap!.deck as unknown as {layerManager:{getLayers:()=>{id:string,props:{getFillColor?:number[]}}[]}};
    const volumes = deck.layerManager.getLayers().filter(l=>l.id.endsWith("-volume"));
    return volumes.length > 0 && volumes.every(l=>l.props.getFillColor?.[3]===76);
  })).toBe(true);
  expect(requests).toBe(loaded);
  fail=true;
  await move(page,16,127.425,35.791);
  await expect(page.getByText(/일부 건물 정보를 불러오지 못했습니다/)).toBeVisible();
  fail=false;
  await page.getByRole("button",{name:"재시도",exact:true}).click();
  await expect(page.getByText(/일부 건물 정보를 불러오지 못했습니다/)).toHaveCount(0);
  await page.screenshot({path:"test-results/city-buildings-desktop.png"});
  await expect.poll(() => page.evaluate(() => window.__jbmap!.deck.props.layers?.flat().every(l => !l || !("id" in l) || !String(l.id).startsWith("buildings-") || ("isLoaded" in l && l.isLoaded)))).toBe(true);
  const beforeZoomOut=requests;
  await move(page,8);
  await expect(page.getByText("건물은 더 확대하면 표시됩니다")).toBeVisible();
  await page.waitForTimeout(300);
  expect(requests).toBe(beforeZoomOut);
  // VWorld counts every question: what has arrived is not asked for again.
  await move(page,16,127.425,35.791);
  await expect(page.getByText(/건물 조회:/)).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__jbmap!.deck.props.layers?.flat().some(l => l && "id" in l && String(l.id).startsWith("buildings-") && "isLoaded" in l && l.isLoaded))).toBe(true);
  expect(requests).toBe(beforeZoomOut);
});

test("the script that brings the buildings can reach nothing, and is not told which page asks", async ({ page }) => {
  const tried = new Set<string>(), referers = new Set<string | undefined>();
  let elsewhere = 0;
  page.on("console", (message) => { if (message.text().startsWith("tried ")) tried.add(message.text()); });
  await page.route("https://elsewhere.example/**", (route) => { elsewhere++; return route.fulfill({ headers: { "access-control-allow-origin": "*" }, body: "" }); });
  await page.route(BUILDINGS, async (route) => {
    const answer = buildingsAnswer(route.request().url());
    referers.add((await route.request().allHeaders()).referer);
    await route.fulfill({ ...answer, body: `(() => {
      const out = [], attempt = (name, what) => { try { out.push(what() === false ? name : name + " REACHED"); } catch { out.push(name); } };
      attempt("page", () => parent.document.title);
      attempt("storage", () => localStorage.length);
      attempt("cookies", () => document.cookie.includes("own"));
      attempt("navigation", () => { top.location.href = "about:blank"; });
      attempt("network", () => { const ask = new XMLHttpRequest(); ask.open("GET", "https://elsewhere.example/", false); ask.send(); });
      console.log("tried " + out.join(", "));
      ${answer.body};
    })()` });
  });
  await page.goto("/?scene=flat");
  await page.evaluate(() => { document.cookie = "own=1"; });
  await page.goto("/?scene=city&region=52110&school=B000005959");
  await expect(page.getByText(/건물 조회:/)).toBeVisible({ timeout: 20000 });
  expect([...tried]).toEqual(["tried page, storage, cookies, navigation, network"]);
  expect(elsewhere).toBe(0);
  expect([...referers]).toEqual([undefined]);
  await expect(page.getByRole("region", { name: "선택한 학교" })).toContainText("전주초등학교");
  // Every frame is gone once it has answered.
  await expect(page.locator("iframe")).toHaveCount(0);
});

test("the script that brings the buildings cannot turn its frame into another site", async ({ page }) => {
  let elsewhere = 0, asked = 0;
  await page.route("https://elsewhere.example/**", (route) => { elsewhere++; return route.fulfill({ contentType: "text/html", body: "" }); });
  // The first one leaves without a word, so nothing takes its frame away. The others answer as usual.
  await page.route(BUILDINGS, (route) => route.fulfill(asked++ ? buildingsAnswer(route.request().url()) : {
    contentType: "application/javascript", body: 'document.currentScript.onload = null; location.href = "https://elsewhere.example/";',
  }));
  await page.goto("/?scene=city&region=52110&school=B000005959");
  await expect(page.getByText(/건물 조회:/)).toBeVisible({ timeout: 20000 });
  await page.waitForTimeout(1000);
  expect(elsewhere).toBe(0);
});

for (const [what, answer] of [
  ["an error page", { contentType: "text/xml", body: '<?xml version="1.0"?><ServiceExceptionReport/>' }],
  ["an answer without the call", { contentType: "application/json", body: '{"response":{"status":"OK"}}' }],
  ["an empty script", { contentType: "application/javascript", body: "" }],
  ["a refusal of the key", { contentType: "application/javascript", body: 'CALL({"response":{"status":"ERROR","error":{"code":"INCORRECT_KEY"}}})' }],
] as const) {
  test(`${what} is a failure at once, not after a long wait`, async ({ page }) => {
    await page.route(BUILDINGS, (route) => {
      const call = new URL(route.request().url()).searchParams.get("callback")!;
      return route.fulfill({ ...answer, body: answer.body.replace("CALL", call) });
    });
    await page.goto("/?scene=city&region=52110&school=B000005959");
    await expect.poll(() => page.evaluate(() => window.__jbmap?.deck.getViewports()[0]?.zoom ?? 0), { timeout: 20000 }).toBeGreaterThan(15.5);
    await expect(page.getByText(/일부 건물 정보를 불러오지 못했습니다/)).toBeVisible({ timeout: 8000 });
    await expect(page.locator("iframe")).toHaveCount(0);
  });
}

test("mobile gates at 16, caps pitch, and remembers explicit flat mode", async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  let requests=0;
  await page.route(BUILDINGS,(route)=>{ requests++; return route.fulfill(buildingsAnswer(route.request().url())); });
  await page.goto("/?scene=city");
  await openMapSettings(page);
  await expect(page.locator("#school-map")).toHaveAttribute("data-map-ready","true");
  await move(page,15.9);
  await page.waitForTimeout(300);
  expect(requests).toBe(0);
  await move(page,16);
  await expect.poll(()=>requests).toBeGreaterThan(0);
  await page.getByRole("radio",{name:"평면 지도"}).click();
  await page.getByRole("radio",{name:"입체 지도"}).click();
  await expect.poll(()=>page.evaluate(()=>(window.__jbmap!.deck.getViewports()[0] as WebMercatorViewport).pitch)).toBe(40);
  await page.screenshot({path:"test-results/city-buildings-mobile.png"});
  await page.getByRole("radio",{name:"평면 지도"}).click();
  await expect(page).toHaveURL(/scene=flat/);
  await page.reload();
  await openMapSettings(page);
  await expect(page.getByRole("radio",{name:"평면 지도"})).toHaveAttribute("aria-checked","true");
  await page.goto("/");
  await openMapSettings(page);
  await expect(page.getByRole("radio",{name:"평면 지도"})).toHaveAttribute("aria-checked","true");
});
