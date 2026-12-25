import { createServer, request as ask } from "node:http";
import type { AddressInfo } from "node:net";
import type { APIRequestContext, Page } from "@playwright/test";

import { BUILDINGS, buildingsAnswer, expect, test } from "./fixtures";

const ready = (page: Page) => expect(page.locator('[data-labels-ready="true"]')).toBeAttached({ timeout: 20000 });
const notice = (page: Page) => page.getByRole("status").filter({ hasText: "오프라인입니다" });
const years = (page: Page) => page.getByRole("group", { name: "조사 연도" });

/** The scripts of a page that did not come. */
const missing = (page: Page) => page.evaluate(() =>
  [...document.scripts].flatMap(({ src }) => src && !performance.getEntriesByName(src).length ? [`no script ${src}`] : []));

/** Opens the map and waits until this browser has its copy. */
async function openAndKeep(page: Page, request: APIRequestContext, address: string) {
  // The development server has no finished page to keep. It is told by this header, which a built app never sends alone.
  test.skip((await request.get("/")).headers()["cache-control"] === "no-store", "빌드한 앱에서만 저장한다");
  const worker = await request.get("/offline/sw.js");
  expect(worker.ok()).toBe(true);
  expect(await worker.text(), "저장할 목록에 첫 화면이 있어야 한다").toMatch(/"?url"?:\s*"\/"/);
  test.slow();
  await page.goto(address);
  await ready(page);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 30_000 }).toBe(true);
}

/** The app at an address of its own, which can be taken away. In every browser this is what a missing connection is for the worker. */
async function borrow(app: string) {
  const { hostname, port } = new URL(app);
  const server = createServer((request, response) => {
    request.pipe(ask({ hostname, port, path: request.url, method: request.method, headers: request.headers }, (answer) => {
      response.writeHead(answer.statusCode!, answer.headers);
      answer.pipe(response);
    }));
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  return {
    address: `http://localhost:${(server.address() as AddressInfo).port}`,
    takeAway: () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }),
  };
}

test.describe("한 번 연 지도", () => {
  test.use({ offlineCopy: true });

  test("서버에 닿지 않아도 저장해 둔 것으로 열리고, 그렇다고 알린다", async ({ page, request, baseURL }) => {
    const { address, takeAway } = await borrow(baseURL!);
    await openAndKeep(page, request, address);
    await takeAway();
    const lost: string[] = [];
    page.on("requestfailed", (one) => lost.push(`${one.url()} ${one.failure()?.errorText}`));
    page.on("pageerror", (error) => lost.push(error.message));
    await page.goto(`${address}/?region=52110&year=2022`);
    // Twice in WebKit the app did not start here, and never when watched: say which scripts did not come.
    await ready(page).catch(async (error: Error) => { throw new Error([error.message, ...await missing(page), ...lost].join("\n")); });
    await expect(page.getByRole("status").filter({ hasText: "이 기기에 저장해 둔 자료입니다" })).toBeVisible();
    await expect(page.getByTestId("topbar-reference-date")).toHaveText("기준 2022-04-01");
  });

  test("연결이 끊겨도 자료를 모두 갖고 열리고, 남의 자료는 저장하지 않는다", async ({ page, context, request, browserName }) => {
    test.skip(browserName !== "chromium", "다른 브라우저에서는 setOffline이 서비스 워커를 거치지 않는다");
    await openAndKeep(page, request, "/");
    const kept = await page.evaluate(async () => {
      const urls: string[] = [];
      for (const name of await caches.keys()) for (const { url } of await (await caches.open(name)).keys()) urls.push(url);
      return urls;
    });
    expect(kept.filter((url) => new URL(url).origin !== new URL(page.url()).origin || url.includes("/api/"))).toEqual([]);
    expect(kept.filter((url) => url.includes("/world/relief")).map((url) => new URL(url).pathname)).toEqual(["/world/relief.webp"]);

    await context.setOffline(true);
    await page.goto("/?region=52110&year=2022");
    await ready(page);
    await expect(notice(page)).toContainText("이 기기에 저장해 둔 자료를 보여 줍니다");
    await expect(page.getByTestId("topbar-reference-date")).toHaveText("기준 2022-04-01");
    // 전주의 2022년과 2026년 학생 수
    await expect(years(page)).toContainText("80,259");
    await expect(years(page)).toContainText("70,444");

    // Some hosts add the deployment to the address of every script.
    expect(await page.evaluate(async () => {
      const script = document.querySelector<HTMLScriptElement>('script[src*="/_next/static/"]')!;
      return (await fetch(`${script.src.split("?")[0]}?dpl=dpl_1`)).ok;
    })).toBe(true);

    // The finder is loaded only when it is opened.
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByRole("combobox", { name: "찾기" }).fill("ㅈㅈㅊㄷ");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("region", { name: "선택한 학교" })).toContainText("전주초등학교");

    // Never opened before, so there is no copy of the page. The map knows the school.
    await page.goto("/school/B000010230");
    await expect(page.getByRole("region", { name: "선택한 학교" })).toContainText("전주중학교", { timeout: 20000 });
    await page.goto("/region/52720");
    await ready(page);
    await expect.poll(() => new URL(page.url()).searchParams.get("region")).toBe("52720");

    await context.setOffline(false);
    await page.getByRole("button", { name: "새로 고침" }).click();
    await ready(page);
    await expect(page.getByText("저장해 둔 자료")).toHaveCount(0);
  });
});

test("연결이 돌아오면 배경지도와 받지 못한 건물을 다시 받는다", async ({ page, context }) => {
  let roads = 0, spotty = true;
  const asked: string[] = [], missed: string[] = [];
  page.on("request", (request) => { if (request.url().includes("api.vworld.kr/req/wmts")) roads++; });
  await page.route(BUILDINGS, (route) => {
    const address = route.request().url(), place = new URL(address).searchParams.get("geomFilter")!;
    asked.push(place);
    if (!spotty || asked.length % 2) return route.fulfill(buildingsAnswer(address));
    missed.push(place);
    return route.abort();
  });
  await page.goto("/?scene=city&region=52110&school=B000005959");
  await ready(page);
  await expect(page.getByText(/일부 건물 정보를 불러오지 못했습니다/)).toBeVisible({ timeout: 15_000 });
  // All that the screen needs has been asked for.
  let before = 0;
  await expect.poll(async () => {
    before = roads + asked.length;
    await page.waitForTimeout(1500);
    return roads + asked.length === before;
  }, { timeout: 20_000 }).toBe(true);
  const firstRoads = roads;
  asked.length = 0;
  spotty = false;

  await context.setOffline(true);
  await expect(notice(page)).toBeVisible();
  await context.setOffline(false);
  await expect(notice(page)).toBeHidden();
  await expect(page.getByText(/일부 건물 정보를 불러오지 못했습니다/)).toBeHidden({ timeout: 10_000 });
  await expect.poll(() => roads, { timeout: 10_000 }).toBeGreaterThan(firstRoads);
  // VWorld counts every question: only the missing buildings are asked for again.
  expect(asked.toSorted()).toEqual(missed.toSorted());
});
