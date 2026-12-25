import type { WebMercatorViewport } from "@deck.gl/core";
import type { Page } from "@playwright/test";

import { expect, openPanel, test } from "./fixtures";

const JEONJU_ELEMENTARY = { id: "B000005959", name: "전주초등학교" };

const finder = (page: Page) => page.getByRole("dialog", { name: "찾기" });
const box = (page: Page) => finder(page).getByRole("combobox", { name: "찾기" });
const ready = (page: Page) => expect(page.locator('[data-labels-ready="true"]')).toBeAttached({ timeout: 20000 });
const camera = (page: Page) => page.evaluate(() => {
  const { longitude, latitude, zoom } = window.__jbmap!.deck.getViewports()[0] as WebMercatorViewport;
  return { longitude, latitude, zoom };
});
/** Where a school stands on the screen, as a share of the map's width and height. */
const placeOf = (page: Page, id: string) => page.evaluate(async (wanted) => {
  const { schools } = (await (await fetch("/data/schools.json")).json()) as { schools: { id: string; lng: number; lat: number }[] };
  const { lng, lat } = schools.find((school) => school.id === wanted)!;
  const viewport = window.__jbmap!.deck.getViewports()[0];
  const [x, y] = viewport.project([lng, lat]);
  return { x: x / viewport.width, y: y / viewport.height, zoom: viewport.zoom };
}, id);

test("초성으로 찾은 학교로 카메라가 날아가고, 뒤로 가기 한 번이면 이전 주소로 돌아온다", async ({ page }) => {
  await page.goto("/?region=52130&q=군산&schoolLevel=mid&scene=city");
  await ready(page);
  const before = page.url();

  await page.keyboard.press("ControlOrMeta+k");
  await box(page).fill("ㅈㅈㅊㄷ");
  await expect(finder(page).getByRole("option").first()).toContainText(JEONJU_ELEMENTARY.name);
  await page.keyboard.press("Enter");

  await expect(finder(page)).toBeHidden();
  await expect(page.getByRole("region", { name: "선택한 학교" })).toContainText(JEONJU_ELEMENTARY.name);
  // Its 시군 is followed, and the search that would have hidden it is gone.
  await expect.poll(() => Object.fromEntries(new URL(page.url()).searchParams)).toEqual({ region: "52110", scene: "city", school: JEONJU_ELEMENTARY.id });
  await expect.poll(async () => (await placeOf(page, JEONJU_ELEMENTARY.id)).zoom).toBeGreaterThan(12);
  const { x, y } = await placeOf(page, JEONJU_ELEMENTARY.id);
  expect(x).toBeGreaterThan(0.1);
  expect(x).toBeLessThan(0.9);
  expect(y).toBeGreaterThan(0.1);
  expect(y).toBeLessThan(0.95);

  await page.goBack();
  await expect(page).toHaveURL(before);
  await expect(page.getByRole("region", { name: "선택한 학교" })).toBeHidden();
});

test("주소가 그대로여도 '전북 전체 보기'는 끌어 놓은 지도를 처음 자리로 되돌린다", async ({ page }) => {
  await page.goto("/?scene=city");
  await ready(page);
  const [first, address] = [await camera(page), page.url()];
  const { width, height } = page.viewportSize()!;
  await page.mouse.move(width / 2, height / 2);
  await page.mouse.down();
  await page.mouse.move(width / 2 + 180, height / 2 + 60, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => Math.abs((await camera(page)).longitude - first.longitude)).toBeGreaterThan(0.05);

  await page.getByRole("button", { name: "찾기", exact: true }).click();
  await finder(page).getByRole("option", { name: /^전북 전체 보기/ }).click();
  await expect.poll(async () => (await camera(page)).longitude).toBeCloseTo(first.longitude, 4);
  expect((await camera(page)).zoom).toBeCloseTo(first.zoom, 4);
  expect(page.url()).toBe(address);
});

test("Esc는 찾기만 닫고 뒤에 열린 패널과 고른 시군은 그대로 둔다", async ({ page }) => {
  await page.goto("/?region=52110&view=statistics");
  await ready(page);
  await openPanel(page);
  const panel = page.getByRole("complementary", { name: "학교 탐색 및 시군 통계" });
  await page.keyboard.press("ControlOrMeta+k");
  await expect(box(page)).toBeFocused();
  await page.keyboard.type("군산");
  await expect(finder(page).getByRole("option", { name: /^군산시/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(finder(page)).toBeHidden();
  await expect(panel).toBeVisible();
  await expect(page).toHaveURL(/region=52110/);
});

test("휴대폰에서는 화면 키보드 위에 열리고, 폐교한 학교는 마지막 조사로 보여준다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await ready(page);
  await page.getByRole("button", { name: "찾기", exact: true }).click();
  await box(page).fill("초등학교");
  await expect(finder(page).getByText(/^외 \d+건/)).toBeAttached();
  const place = (await finder(page).boundingBox())!;
  expect(place.y + place.height).toBeLessThan(844 * 0.6);

  await box(page).fill("금암초");
  await finder(page).getByRole("option", { name: /^금암초등학교/ }).click();
  const card = page.getByRole("region", { name: "선택한 학교" });
  await expect(card).toContainText("2025년 조사부터 폐교");
  await expect(card).toContainText("14명");
  await expect(page).toHaveURL(/year=2024/);
});
