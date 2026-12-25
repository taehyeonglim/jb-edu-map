import type { WebMercatorViewport } from "@deck.gl/core";
import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";

const story = (page: Page) => page.getByRole("region", { name: "이야기" });
const headline = (page: Page) => story(page).getByTestId("story-headline");
const ready = (page: Page) => expect(page.locator('[data-labels-ready="true"]')).toBeAttached({ timeout: 20000 });
const address = (page: Page) => Object.fromEntries(new URL(page.url()).searchParams);
const camera = (page: Page) => page.evaluate(() => {
  const { longitude, latitude, zoom } = window.__jbmap!.deck.getViewports()[0] as WebMercatorViewport;
  return { longitude, latitude, zoom };
});
/** Left, top, right and bottom of a 시군 on the screen. */
const placeOf = (page: Page, code: string) => page.evaluate(async (wanted) => {
  const { features } = (await (await fetch("/data/regions.geojson")).json()) as { features: { properties: { code: string; bbox: number[] } }[] };
  const [west, south, east, north] = features.find(({ properties }) => properties.code === wanted)!.properties.bbox;
  const viewport = window.__jbmap!.deck.getViewports()[0];
  const corners = [[west, south], [west, north], [east, south], [east, north]].map((corner) => viewport.project(corner));
  return { left: Math.min(...corners.map(([x]) => x)), top: Math.min(...corners.map(([, y]) => y)), right: Math.max(...corners.map(([x]) => x)), bottom: Math.max(...corners.map(([, y]) => y)) };
}, code);
/** Everything around the map that the story puts away. */
const controls = (page: Page) => [page.getByRole("banner"), page.locator(".cyber-legend"), page.getByRole("button", { name: "학교·통계", exact: true }), page.getByRole("group", { name: "조사 연도" })];

test("이야기는 화면을 비우고 스스로 다음 장면으로 가며, 뒤로 가기 한 번이면 보던 지도로 돌아온다", async ({ page }) => {
  // It does not go on by itself for those who want less motion, like the other browsers' configuration.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/?indicator=teachers_total&region=52130&scene=city");
  await ready(page);
  const before = page.url();
  await page.getByRole("button", { name: "이야기로 보기" }).click();

  await expect(headline(page)).toHaveText("전북의 학생은 165,958명입니다.");
  for (const control of controls(page)) await expect(control).toBeHidden();
  // The map still says where it comes from.
  await expect(page.getByTestId("basemap-attribution")).toBeVisible();
  await expect.poll(() => address(page)).toEqual({ scene: "city", story: "1" });
  const province = await camera(page);

  await expect(headline(page)).toHaveText(/전주시의 학교에 다닙니다/, { timeout: 15000 });
  await expect.poll(() => address(page)).toEqual({ scene: "city", story: "2", region: "52110" });
  await expect.poll(async () => (await camera(page)).zoom - province.zoom).toBeGreaterThan(1);
  // Its place on the screen is beside the words, not under them.
  const words = (await story(page).locator("[data-map-obstacle='story']").boundingBox())!;
  await expect.poll(async () => (await placeOf(page, "52110")).left).toBeGreaterThan(words.x + words.width);

  await page.goBack();
  await expect(page).toHaveURL(before);
  await expect(story(page)).toBeHidden();
  for (const control of controls(page)) await expect(control).toBeVisible();
});

test("지도를 건드리면 멈추고, 닫으면 그 장면의 지도가 원래 화면에 맞춰 남는다", async ({ page }) => {
  await page.goto("/?scene=city&story=2");
  await ready(page);
  await expect(headline(page)).toHaveText(/전주시의 학교에 다닙니다/);
  const { width, height } = page.viewportSize()!;
  await page.mouse.move(width * 0.7, height / 2);
  await page.mouse.down();
  await page.mouse.move(width * 0.7 - 160, height / 2 + 40, { steps: 6 });
  await page.mouse.up();
  await expect(story(page).getByRole("button", { name: "재생" })).toBeVisible();
  await page.waitForTimeout(9500);
  expect(address(page).story).toBe("2");

  // The next scene brings the map back, and the last one hands over to the finder.
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => address(page).story).toBe("2");
  await page.keyboard.press("Escape");
  await expect(story(page)).toBeHidden();
  await expect.poll(() => address(page)).toEqual({ scene: "city", region: "52110" });
  // Inside what the header and the years leave free again.
  const header = (await page.locator("[data-map-obstacle='header']").boundingBox())!;
  const years = (await page.getByRole("group", { name: "조사 연도" }).boundingBox())!;
  await expect.poll(async () => { const { top, bottom } = await placeOf(page, "52110"); return top > header.y + header.height && bottom < years.y; }).toBe(true);
});

test.describe("휴대폰", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("글은 지도 아래에 서고, 마지막 장면의 찾기에서 고른 학교로 이어진다", async ({ page }) => {
    await page.goto("/?scene=city");
    await ready(page);
    await page.getByRole("button", { name: "이야기로 보기" }).tap();
    await expect(headline(page)).toHaveText("전북의 학생은 165,958명입니다.");
    const words = (await story(page).locator("[data-map-obstacle='story']").boundingBox())!;
    expect(words.y).toBeGreaterThan(844 * 0.4);
    expect(words.y + words.height).toBeLessThanOrEqual(844);
    await expect.poll(async () => (await placeOf(page, "52790")).bottom).toBeLessThan(words.y);

    await story(page).getByRole("button", { name: "6. 우리 학교" }).tap();
    await expect.poll(() => address(page).school).toBe("B000026538");
    await story(page).getByRole("button", { name: "우리 학교 찾기" }).tap();
    const finder = page.getByRole("dialog", { name: "찾기" });
    await finder.getByRole("combobox", { name: "찾기" }).fill("ㅈㅈㅊㄷ");
    await finder.getByRole("option", { name: /^전주초등학교/ }).tap();
    await expect(story(page)).toBeHidden();
    await expect(page.getByRole("region", { name: "선택한 학교" })).toContainText("전주초등학교");
    await page.goBack();
    await expect(story(page)).toBeVisible();
  });
});
