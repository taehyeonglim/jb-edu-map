import type { Page } from "@playwright/test";

import { expect, openPanel, test } from "./fixtures";

const TOTALS = { 2022: "189,764", 2023: "184,736", 2024: "179,984", 2025: "174,003", 2026: "165,958" };
const HWAJEONG = "전주화정초등학교";

const bar = (page: Page) => page.getByRole("group", { name: "조사 연도" });
const stop = (page: Page, year: number) => bar(page).getByRole("radio", { name: new RegExp(`^${year}년`) });
const ready = (page: Page) => expect(page.locator('[data-labels-ready="true"]')).toBeAttached({ timeout: 20000 });

/** What the map itself draws for each school, not what the panels say. */
const pillars = (page: Page) =>
  page.evaluate(() => {
    type School = { id: string; name: string; students: number | null };
    type Pillars = { id: string; props: { data: School[]; getElevation: (school: School) => number } };
    const layer = (window.__jbmap!.deck.props.layers as unknown as Pillars[]).find((candidate) => candidate?.id === "school-columns");
    return layer ? layer.props.data.map((school) => ({ ...school, height: layer.props.getElevation(school) })) : [];
  });
const pillarOf = async (page: Page, name: string) => (await pillars(page)).find((school) => school.name === name);

test("연도를 고르면 지도와 전북 현황이 함께 그 해로 바뀌고 주소에 남는다", async ({ page }) => {
  await page.goto("/?schoolChart=columns&world=0");
  await ready(page);
  await expect(stop(page, 2026)).toBeChecked();
  const now = (await pillarOf(page, HWAJEONG))!;
  expect(now.students).toBe(1494);

  await stop(page, 2023).click();
  await expect.poll(async () => (await pillarOf(page, HWAJEONG))?.students).toBe(1704);
  await expect(page).toHaveURL(/[?&]year=2023(&|$)/);
  await expect(page.getByTestId("topbar-reference-date")).toHaveText("기준 2023-04-01");
  await expect(page.getByTestId("metric-legend")).toContainText(`전북 전체 ${TOTALS[2023]}명`);
  // One scale for all five surveys: the pillar is taller by exactly the students it lost since.
  expect((await pillarOf(page, HWAJEONG))!.height / now.height).toBeCloseTo(1704 / 1494, 6);

  await page.reload();
  await ready(page);
  await expect(stop(page, 2023)).toBeChecked();
  await stop(page, 2026).click();
  await expect.poll(async () => (await pillarOf(page, HWAJEONG))?.students).toBe(1494);
  await expect(page).not.toHaveURL(/year=/);
});

test("재생하면 2022년부터 2026년까지 차례로 보여주고 멈춘다", async ({ page }) => {
  await page.goto("/?schoolChart=columns");
  await ready(page);
  await bar(page).getByRole("button", { name: "2022년부터 재생" }).click();
  for (const [year, total] of Object.entries(TOTALS)) {
    await expect(stop(page, Number(year))).toBeChecked({ timeout: 8000 });
    await expect(page.getByTestId("metric-legend")).toContainText(`전북 전체 ${total}명`);
  }
  await expect(bar(page).getByRole("button", { name: "2022년부터 재생" })).toBeVisible();
});

test("재생 중에 연도를 직접 고르면 그 해에서 멈춘다", async ({ page }) => {
  await page.goto("/");
  await ready(page);
  await bar(page).getByRole("button", { name: "2022년부터 재생" }).click();
  await expect(stop(page, 2023)).toBeChecked({ timeout: 8000 });
  await stop(page, 2025).click();
  await expect(bar(page).getByRole("button", { name: "2025년부터 재생" })).toBeVisible();
  await page.waitForTimeout(2000);
  await expect(stop(page, 2025)).toBeChecked();
});

test("폐교된 학교는 있던 해의 지도에만 있고, 고르면 그 뒤를 알려준다", async ({ page }) => {
  await page.goto("/?schoolChart=columns&year=2023&school=closed:geumam-gunsan&world=0");
  await ready(page);
  const card = page.getByTestId("school-hud");
  await expect(card.getByRole("heading", { name: "금암초등학교" })).toBeVisible();
  await expect(card).toContainText("조사부터 폐교");
  await expect(card.getByText("연도별 학생수")).toBeVisible();
  expect((await pillars(page)).some((school) => school.id === "closed:geumam-gunsan")).toBe(true);
  await stop(page, 2026).click();
  await expect.poll(async () => (await pillars(page)).some((school) => school.id === "closed:geumam-gunsan")).toBe(false);
  await expect(card).toContainText("자료 없음");
});

test("해마다 조사하지 않는 지표에서는 연도를 바꿀 수 없다고 알린다", async ({ page }) => {
  await page.goto("/?indicator=closed_schools&year=2023");
  await ready(page);
  for (const radio of await bar(page).getByRole("radio", { includeHidden: true }).all()) await expect(radio).toBeDisabled();
  await expect(bar(page)).toContainText("해마다 조사한 값이 없는 지표입니다 · 2026-07-16 기준");
});

test("추이 그래프에서 연도를 눌러도 지도가 그 해로 바뀐다", async ({ page }) => {
  await page.goto("/?view=statistics&schoolChart=columns&world=0");
  await openPanel(page);
  await page.getByRole("region", { name: "전북 전체 학생수 시계열 추이" }).getByRole("button", { name: /2022/ }).click();
  await expect(stop(page, 2022)).toBeChecked();
  await expect.poll(async () => (await pillarOf(page, HWAJEONG))?.students).toBe(1683);
});

for (const [width, height, path] of [
  [1440, 900, "/"], [1280, 720, "/"], [1024, 768, "/"], [1024, 768, "/?indicator=closed_schools"],
  [820, 1100, "/"], [820, 1100, "/?indicator=closed_schools"], [390, 844, "/"], [390, 844, "/?indicator=closed_schools"], [360, 640, "/"], [390, 844, "/?school=B000005959"],
  [844, 390, "/"], [844, 390, "/?indicator=closed_schools"], [667, 375, "/"], [667, 375, "/?school=B000005959"],
] as const) {
  test(`연도 막대가 ${width}×${height} ${path} 화면에서 다른 조작부와 겹치지 않는다`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto(path);
    await ready(page);
    const problems = () =>
      page.evaluate(() => {
        const timeline = document.querySelector<HTMLElement>('[data-map-obstacle="timeline"]')!;
        const own = timeline.getBoundingClientRect();
        const found: string[] = [];
        if (own.left < 0 || own.right > innerWidth || own.bottom > innerHeight) found.push("화면 밖");
        for (const other of document.querySelectorAll<HTMLElement>("[data-map-obstacle], .deck-widget, [data-testid=school-hud]")) {
          const box = other.getBoundingClientRect();
          if (other === timeline || !box.width || !box.height) continue;
          if (own.left < box.right && own.right > box.left && own.top < box.bottom && own.bottom > box.top)
            found.push(other.dataset.mapObstacle ?? other.dataset.testid ?? other.className);
        }
        // Nothing inside may run past the frame either.
        for (const part of timeline.querySelectorAll<HTMLElement>("button, span:not(.sr-only), strong")) {
          const box = part.getBoundingClientRect();
          if (part.closest('[data-notice="false"]') && box.width <= 1) continue;
          if (box.width && (box.right > own.right + 0.5 || box.bottom > own.bottom + 0.5 || part.scrollWidth > part.clientWidth + 1 && getComputedStyle(part).overflow !== "visible"))
            found.push(`넘침: ${part.textContent}`);
        }
        return found;
      });
    expect(await problems()).toEqual([]);
    if (width >= 1024) {
      await openPanel(page);
      await expect.poll(problems).toEqual([]);
    }
  });
}

test("시군 통계 패널의 내용이 지도 영역을 늘려 화면을 밀지 않는다", async ({ page }) => {
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.goto("/?view=statistics&region=52720");
    await ready(page);
    await openPanel(page);
    await expect(page.getByText("표로 보기").first()).toBeAttached();
    const pushed = await page.evaluate(() => {
      const main = document.querySelector("#school-map")!.closest("main")!.parentElement!;
      return main.scrollHeight - main.clientHeight;
    });
    expect(pushed).toBe(0);
  }
});
