import { openPanel, docShot, expect, test } from "./fixtures";

test("switching the indicator updates the legend, with no console errors", async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      consoleErrors.push(message.text());
    }
  });
  page.on("pageerror", (error) => {
    consoleErrors.push(error.message);
  });

  await page.goto("/");
  await openPanel(page);
    await page.getByRole("tab", { name: "시군 통계" }).click();
  await expect(page.locator("#deckgl-overlay")).toBeVisible({ timeout: 15000 });
  await expect(page.locator('[data-map-ready="true"]')).toBeAttached({ timeout: 20000 });

  // Default indicator (DEFAULT_INDICATOR_ID = students_total, label "학생수").
  const legendLabel = page.getByTestId("legend-indicator-label");
  await expect(legendLabel).toHaveText("학생수");

  await docShot(page, "indicator-before");

  // Task 3: the radios now live behind TopBar's IndicatorMenu popover
  // (button + dialog), not inline in the header — open it first.
  await page.getByRole("button", { name: /^전체 지표/ }).click();
  await expect(page.getByRole("dialog", { name: "전체 지표 선택" })).toBeVisible();
  await page.getByRole("radio", { name: "학급당 학생수" }).click();
  await expect(legendLabel).toHaveText("학급당 학생수");

  // Let the 600ms height/color transition (regionLayers.ts's `transitions`)
  // settle before the second screenshot, purely for a cleaner capture — this
  // test makes no pixel-comparison assertion either way.
  await page.waitForTimeout(700);
  await docShot(page, "indicator-after");

  expect(consoleErrors).toEqual([]);
});

for (const [width, height] of [[1920, 1080], [1440, 900], [1280, 720], [1024, 768], [390, 844]]) {
  test(`전체 지표 메뉴가 ${width}×${height}에서 잘리지 않고 폭을 다 쓴다`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/?world=0");
    await page.getByRole("button", { name: /^전체 지표/ }).click();
    const menu = page.getByRole("dialog", { name: "전체 지표 선택" });
    await expect(menu).toBeVisible();
    const box = (await menu.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y + box.height).toBeLessThanOrEqual(height);
    const ends = await menu.getByRole("radio").evaluateAll((radios) => radios.map((radio) => radio.closest("div")!.getBoundingClientRect().right));
    expect(box.x + box.width - Math.max(...ends)).toBeLessThan(30);
  });
}
