import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";

const ready = (page: Page) => expect(page.locator('[data-labels-ready="true"]')).toBeAttached({ timeout: 20000 });
const notice = (page: Page) => page.getByRole("status").filter({ hasText: "오프라인입니다" });
const years = (page: Page) => page.getByRole("group", { name: "조사 연도" });

test.describe("한 번 연 지도", () => {
  test.use({ serviceWorkers: "allow" });

  test("연결이 끊겨도 자료를 모두 갖고 열리고, 남의 자료는 저장하지 않는다", async ({ page, context, request }) => {
    const worker = await request.get("/offline/sw.js");
    expect(worker.ok()).toBe(true);
    // The development server has no finished files to keep.
    test.skip(!(await worker.text()).includes("/_next/static/chunks/"), "빌드한 앱에서만 저장한다");
    test.slow();

    await page.goto("/");
    await ready(page);
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 30_000 }).toBe(true);
    const kept = await page.evaluate(async () => {
      const urls: string[] = [];
      for (const name of await caches.keys()) for (const { url } of await (await caches.open(name)).keys()) urls.push(url);
      return urls;
    });
    expect(kept.filter((url) => new URL(url).origin !== new URL(page.url()).origin || url.includes("/api/"))).toEqual([]);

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
      const script = document.querySelector<HTMLScriptElement>('script[src*="/_next/static/chunks/"]')!;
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

test("연결이 돌아오면 배경지도와 건물을 다시 받는다", async ({ page, context }) => {
  const asked = { roads: 0, buildings: 0 };
  page.on("request", (request) => {
    if (request.url().includes("api.vworld.kr")) asked.roads++;
    if (request.url().includes("/api/buildings/")) asked.buildings++;
  });
  await page.goto("/?scene=city&region=52110&school=B000005959");
  await ready(page);
  await expect.poll(() => asked.roads > 0 && asked.buildings > 0, { timeout: 15_000 }).toBe(true);
  // All that the screen needs has been asked for.
  let before = { roads: 0, buildings: 0 };
  await expect.poll(async () => {
    before = { ...asked };
    await page.waitForTimeout(1500);
    return asked.roads === before.roads && asked.buildings === before.buildings;
  }, { timeout: 20_000 }).toBe(true);

  await context.setOffline(true);
  await expect(notice(page)).toBeVisible();
  await context.setOffline(false);
  await expect(notice(page)).toBeHidden();
  await expect.poll(() => asked.roads > before.roads && asked.buildings > before.buildings, { timeout: 10_000 }).toBe(true);
});
