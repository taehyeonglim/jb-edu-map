import { test, expect, docShot } from "./fixtures";

for (const [width, height, indicator] of [[1440, 900, "students_total"], [390, 844, "students_total"], [390, 844, "students_per_class"]] as const) {
  test(`학교 카드의 두 링크가 ${width}×${height} ${indicator}에서 한 줄에 나란히 다 보인다`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto(`/?world=0&region=52110&school=B000005959&indicator=${indicator}`);
    const card = page.getByTestId("school-hud");
    await expect(card.getByText("연도별 학생수")).toBeVisible({ timeout: 20_000 });
    // From the card's edge to the words themselves: the boxes around them are taller, for a finger.
    await expect.poll(() => card.evaluate((element) => {
      const words = [...element.querySelectorAll("a, button")].filter((link) => /보기$/.test(link.textContent!)).map((link) => {
        const range = document.createRange();
        range.selectNodeContents(link);
        return range.getBoundingClientRect();
      });
      const middles = words.map((box) => (box.top + box.bottom) / 2);
      return { links: words.length, level: Math.abs(middles[0] - middles[1]) < 1, whole: words.every((box) => box.bottom + 3 < element.getBoundingClientRect().bottom) };
    })).toEqual({ links: 2, level: true, whole: true });
  });
}

test("휴대폰에서 지도 위 버튼들의 글자가 한 줄에 나란하다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?world=0");
  await expect(page.getByRole("button", { name: "지도 저장", exact: true })).toBeVisible({ timeout: 20_000 });
  const middles = await page.locator(".cyber-corner button, .cyber-settings summary").evaluateAll((buttons) => buttons.map((button) => {
    const range = document.createRange();
    range.selectNodeContents(button);
    const { top, bottom } = range.getBoundingClientRect();
    return (top + bottom) / 2;
  }));
  expect(middles.length).toBeGreaterThan(2);
  expect(Math.max(...middles) - Math.min(...middles)).toBeLessThan(1.5);
});

for (const [width, height] of [[1440, 900], [1024, 768], [390, 844], [360, 640], [844, 390], [667, 375]]) {
  test(`관제실 ${width}×${height}: 전체 지도와 HUD가 컨트롤을 가리지 않는다`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/?scene=flat&region=52110&school=B000005959");
    const hud = page.getByTestId("school-hud");
    // The card comes with the map's first frame, which a software renderer may take seconds to draw.
    await expect(hud).toBeVisible({ timeout: 20_000 });
    await expect.poll(() => page.evaluate(() => {
      const card = document.querySelector('[data-testid="school-hud"]')!.getBoundingClientRect();
      const map = document.getElementById("school-map")!.getBoundingClientRect();
      const obstacles = Array.from(document.querySelectorAll('[data-map-obstacle], .deck-widget')).map((el) => el.getBoundingClientRect()).filter((r) => r.width && r.height);
      return {
        fullMap: map.width === innerWidth && map.height === innerHeight,
        fits: card.left >= 0 && card.right <= innerWidth && card.top >= 0 && card.bottom <= innerHeight,
        overlaps: obstacles.some((r) => card.left < r.right && card.right > r.left && card.top < r.bottom && card.bottom > r.top),
        horizontalScroll: document.documentElement.scrollWidth > innerWidth,
        cut: document.querySelector('[data-testid="school-hud"] dl')!.getBoundingClientRect().bottom > card.bottom,
      };
    })).toEqual({ fullMap: true, fits: true, overlaps: false, horizontalScroll: false, cut: false });
    await expect(page.getByRole("button", { name: "학교 HUD 닫기" })).toBeInViewport();
    if (width >= 1024) {
      const metrics = page.getByRole("navigation", { name: "전체 지도 지표" });
      let reachable = 0;
      for (const group of ["소규모·통폐합", "교원·인프라", "취약·특수", "규모"]) {
        await metrics.getByText(group, { exact: true }).click();
        await expect(metrics.getByRole("group", { name: group, exact: true })).toBeVisible();
        for (const button of await metrics.getByRole("button").all()) {
          await expect(button).toBeInViewport({ ratio: 0.99 });
          expect((await button.boundingBox())!.height).toBe(28);
          reachable++;
        }
      }
      expect(reachable).toBe(18);
      expect((await metrics.boundingBox())!.height, "지표 버튼은 한 줄").toBeLessThan(40);
      await expect(page.getByRole("button", { name: "학교명", exact: true })).toBeVisible();
      await metrics.getByRole("button", { name: "학급수", exact: true }).click();
      await expect(page).toHaveURL(/indicator=classes_total/);
      await expect(metrics.getByRole("button", { name: "학급수", exact: true })).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByRole("tabpanel", { name: "시군 통계", exact: true })).toBeVisible();
    }
    await docShot(page, `control-room-${width}`);
    await page.getByRole("button", { name: "학교·통계", exact: true }).click();
    await page.getByRole("tab", { name: "학교 탐색", exact: true }).click();
    await expect(page.getByRole("searchbox", { name: "학교명 검색" })).toBeVisible();
    expect((await page.locator("#school-map").boundingBox())!.width).toBe(width);
    await page.getByRole("button", { name: "패널 닫기", exact: true }).click();
    await expect(hud).toBeVisible();
    if (width < 1024) {
      await page.locator("summary").filter({ hasText: "지도 설정" }).click();
      await expect(hud).toHaveCount(0);
      await page.locator("summary").filter({ hasText: "지도 설정" }).click();
      await expect(hud).toBeVisible();
    }
    if (width === 1440) {
      const marker = page.locator('[data-testid="school-hud-anchor"] circle').first();
      const before = Number(await marker.getAttribute("cx"));
      await page.mouse.move(1240, 480);
      await page.mouse.down();
      await page.mouse.move(1176, 480, { steps: 10 });
      await page.mouse.up();
      await expect.poll(async () => Math.abs(Number(await marker.getAttribute("cx")) - before)).toBeGreaterThan(20);
      await expect(hud).toBeVisible();
    }
  });
}
