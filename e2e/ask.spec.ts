import type { WebMercatorViewport } from "@deck.gl/core";
import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";

const opener = (page: Page) => page.getByRole("button", { name: "지도에게 묻기", exact: true });
const panel = (page: Page) => page.getByRole("complementary", { name: "지도에게 묻기" });
const box = (page: Page) => panel(page).getByRole("textbox", { name: "질문" });

/** Opens the panel, but only on a server that was started for the tests: with the key of a real one every question costs money. */
async function open(page: Page, url = "/") {
  await page.goto(url);
  await expect(page.locator('[data-labels-ready="true"]')).toBeAttached({ timeout: 20000 });
  test.skip(!(await page.evaluate(() => "__jbmap" in window)), "this server was not started for the tests");
  await opener(page).click();
  await expect(box(page)).toBeVisible();
}
async function ask(page: Page, question: string) {
  await box(page).fill(question);
  await box(page).press("Enter");
}
const newest = (page: Page) => panel(page).locator("article");
/** The page itself notes that it has looked like this: a state that lasts a second or two may be gone before a look from outside. */
const noteWhen = (page: Page, look: () => boolean) => page.evaluate(`new MutationObserver(() => {
  if ((${look})()) document.documentElement.dataset.noted = "true";
}).observe(document.body, { subtree: true, childList: true, characterData: true })`);
const noted = (page: Page) => expect(page.locator("html")).toHaveAttribute("data-noted", "true");
/** The borders of a 시군 on the screen. */
const bordersOf = (page: Page, code: string) => page.evaluate(async (wanted) => {
  const { features } = (await (await fetch("/data/regions.geojson")).json()) as { features: { properties: { code: string; bbox: number[] } }[] };
  const [west, south, east, north] = features.find(({ properties }) => properties.code === wanted)!.properties.bbox;
  const viewport = window.__jbmap!.deck.getViewports()[0] as WebMercatorViewport;
  const corners = [[west, south], [east, south], [east, north], [west, north]].map((corner) => viewport.project(corner));
  const xs = corners.map(([x]) => x), ys = corners.map(([, y]) => y);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}, code);
const regionInAddress = (page: Page) => new URL(page.url()).searchParams.get("region");

const FALL = "학생이 가장 많이 줄어든 시군은 어디인가요?";

test("찾은 표를 먼저 보여 주고, 지도가 답의 시군으로 가며, 숫자를 누르면 표의 칸으로 간다", async ({ page }) => {
  await open(page);
  // Claude is still writing, but what it has found is already there.
  await noteWhen(page, () => !!document.querySelector(".cyber-ask table") && [...document.querySelectorAll(".cyber-ask button")].some(({ textContent }) => textContent === "멈추기"));
  await ask(page, FALL);
  await expect(panel(page).getByRole("table", { name: "시군별 학생수, 2022년과 2026년" })).toBeVisible();
  await noted(page);
  await expect(newest(page)).toContainText("가장 많이 줄어든 시군은 전주시입니다");

  await expect.poll(() => regionInAddress(page)).toBe("52110");
  const { x, width } = (await panel(page).boundingBox())!;
  await expect.poll(async () => { const { left, right } = await bordersOf(page, "52110"); return left > x + width && right - left > 300; }).toBe(true);

  await panel(page).getByRole("button", { name: "9,815명", exact: true }).click();
  await expect(panel(page).getByRole("cell", { name: "−9,815명" })).toBeFocused();

  // One step back undoes what the answer did to the map, and leaves the answer.
  await page.goBack();
  await expect.poll(() => regionInAddress(page)).toBeNull();
  await expect(newest(page)).toContainText("가장 많이 줄어든 시군은 전주시입니다");
});

test("자료에 없는 숫자가 든 답은 다시 써도 보여 주지 않는다", async ({ page }) => {
  await open(page);
  await noteWhen(page, () => !!document.querySelector(".cyber-ask article")?.textContent?.includes("자료에 없는 숫자가 있어 답을 다시 쓰는 중"));
  await ask(page, "2030년에는 학생이 몇 명인가요?");
  await noted(page);
  await expect(newest(page)).toContainText("답을 보여드리지 않습니다");
  await expect(panel(page)).not.toContainText(/140,000|139,000/);
  await expect(panel(page).getByRole("button", { name: "다시 묻기" })).toBeVisible();
});

test("이번 달 한도를 다 쓰면 그렇게 말한다", async ({ page }) => {
  await open(page);
  await ask(page, "이번 달 한도를 넘었나요?");
  await expect(newest(page)).toContainText("이번 달에 답할 수 있는 양을 모두 썼습니다");
  await expect(panel(page).getByRole("button", { name: "다시 묻기" })).toBeHidden();
});

test.describe("눕힌 휴대폰", () => {
  test.use({ viewport: { width: 844, height: 390 } });

  test("답은 왼쪽에, 답의 시군은 그 오른쪽에 보인다", async ({ page }) => {
    await open(page);
    await ask(page, FALL);
    await expect(newest(page)).toContainText("가장 많이 줄어든 시군은 전주시입니다");
    const header = (await page.getByRole("banner").boundingBox())!, answers = (await panel(page).boundingBox())!;
    expect(answers.width).toBeLessThan(844 * 0.55);
    expect(answers.height).toBeGreaterThan(390 * 0.8);
    await expect.poll(async () => {
      const { left, right, top, bottom } = await bordersOf(page, "52110");
      return left > answers.x + answers.width && right < 844 && top > header.y + header.height && bottom < 390 && bottom - top > 120;
    }).toBe(true);
    for (const name of ["학교·통계", "지도에게 묻기"]) {
      const { x } = (await page.getByRole("button", { name, exact: true }).boundingBox())!;
      expect(x, name).toBeGreaterThanOrEqual(answers.x + answers.width);
    }
  });
});

test.describe("휴대폰", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("답은 아래에, 답의 시군은 그 위 남은 자리에 보인다", async ({ page }) => {
    await open(page);
    await ask(page, FALL);
    await expect(newest(page)).toContainText("가장 많이 줄어든 시군은 전주시입니다");
    const header = (await page.getByRole("banner").boundingBox())!, answers = (await panel(page).boundingBox())!;
    await expect.poll(async () => {
      const { top, bottom } = await bordersOf(page, "52110");
      return top > header.y + header.height && bottom < answers.y && bottom - top > 80;
    }).toBe(true);
    // The cell is brought into what can be seen of the panel.
    await panel(page).getByRole("button", { name: "9,815명", exact: true }).click();
    await expect(panel(page).getByRole("cell", { name: "−9,815명" })).toBeInViewport();
  });

  test("앞의 질문을 펼치면 표가 최신 조사부터 보인다", async ({ page }) => {
    await open(page);
    await ask(page, "초1 학생은 2022년보다 얼마나 줄었나요?");
    await expect(newest(page)).toContainText("비율로는");
    await ask(page, "안녕하세요");
    await expect(newest(page)).toContainText("그 자료가 없습니다");
    await panel(page).getByText("초1 학생은 2022년보다 얼마나 줄었나요?").click();
    await panel(page).getByText("전북 학년별 학생, 2022~2026년").click();
    const rows = panel(page).getByRole("group", { name: "전북 학년별 학생, 2022~2026년" });
    await expect.poll(() => rows.evaluate(({ scrollLeft, clientWidth, scrollWidth }) => ({ wide: scrollWidth > clientWidth, atTheEnd: scrollLeft + clientWidth > scrollWidth - 2 }))).toEqual({ wide: true, atTheEnd: true });
    // It stays where it is while the surveys go by.
    const room = (await rows.boundingBox())!, more = (await rows.getByRole("button", { name: /줄 더 보기/ }).boundingBox())!;
    expect([more.x >= room.x, more.x + more.width <= room.x + room.width]).toEqual([true, true]);
  });
});
