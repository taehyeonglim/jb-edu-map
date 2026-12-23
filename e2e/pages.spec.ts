import { expect, test } from "./fixtures";

test("지도에서 고른 학교의 페이지로 가고, 페이지에서 지도로 돌아온다", async ({ page }) => {
  await page.goto("/?region=52110&school=B000005959");
  await page.getByRole("region", { name: "선택한 학교" }).getByRole("link", { name: "페이지로 보기" }).click();
  await expect(page).toHaveURL("/school/B000005959");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("전주초등학교");
  await expect(page).toHaveTitle("전주초등학교 | 전북교육지도");

  // A page scrolls; the map never does.
  await page.mouse.move(400, 400);
  await page.mouse.wheel(0, 600);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);

  await page.getByRole("link", { name: "지도에서 보기" }).click();
  await expect(page.getByRole("region", { name: "선택한 학교" })).toContainText("전주초등학교", { timeout: 20000 });
  await expect(page).toHaveURL(/school=B000005959/);
  expect(await page.evaluate(() => [scrollY, document.documentElement.scrollHeight - innerHeight])).toEqual([0, 0]);

  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("전주초등학교");
});

test("학교에서 가까운 학교로, 시군으로, 사진 위의 다른 시군으로 간다", async ({ page }) => {
  await page.goto("/school/B000005959");
  await page.getByRole("region", { name: "가까운 초등학교" }).getByRole("link", { name: "전주진북초등학교" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("전주진북초등학교");
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  await page.getByRole("link", { name: "전주시", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("전주시");
  await page.getByRole("navigation", { name: "사진에서 다른 시군 고르기" }).getByRole("link", { name: "무주군" }).click();
  await expect(page).toHaveURL("/region/52730");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("무주군");
});

test("보낸 링크에는 그 학교의 이름, 숫자, 그림이 딸려 간다", async ({ page, request }) => {
  for (const [path, name, lead] of [["/school/kedi-450061771", "전북맹아학교", "학생 103명이 다닙니다."], ["/region/52130", "군산시", "학생 26,003명이 다닙니다."]]) {
    await page.goto(path);
    const meta = (key: string) => page.locator(`meta[property="${key}"], meta[name="${key}"]`).getAttribute("content");
    expect(await meta("og:title")).toBe(name);
    expect(await meta("og:description")).toContain(lead);
    expect(new URL((await meta("og:url"))!).pathname).toBe(path);
    expect(new URL((await page.locator('link[rel="canonical"]').getAttribute("href"))!).pathname).toBe(path);
    expect(await meta("twitter:image")).toBe(await meta("og:image"));
    const image = new URL((await meta("og:image"))!);
    expect(image.pathname).toContain(path);
    const answer = await request.get(image.pathname + image.search);
    expect(answer.status()).toBe(200);
    // With its letters it is a PNG; if they cannot be fetched, the bare photo.
    expect(answer.headers()["content-type"]).toMatch(/^image\/(png|jpeg)/);
    expect((await answer.body()).length).toBeGreaterThan(50_000);
  }
});

test("지도의 링크에는 실제 자료로 찍은 사진이 딸려 간다", async ({ page, request }) => {
  await page.goto("/");
  const meta = (key: string) => page.locator(`meta[property="${key}"], meta[name="${key}"]`).getAttribute("content");
  expect(await meta("og:title")).toBe("전북교육지도");
  expect(await meta("twitter:card")).toBe("summary_large_image");
  expect(await meta("twitter:image")).toBe(await meta("og:image"));
  const image = new URL((await meta("og:image"))!);
  expect(image.pathname).toMatch(/^\/opengraph-image/);
  const answer = await request.get(image.pathname + image.search);
  expect(answer.status()).toBe(200);
  expect(answer.headers()["content-type"]).toMatch(/^image\/(png|jpeg)/);
  expect((await answer.body()).length).toBeGreaterThan(50_000);
});

test("폐교한 학교도 찾을 수 있고, 없는 학교는 지도로 안내한다", async ({ page }) => {
  expect((await page.goto("/school/closed-geumam-gunsan"))!.status()).toBe(200);
  await expect(page.getByText("2025년 조사부터 폐교입니다.")).toBeVisible();
  for (const path of ["/school/nowhere", "/region/99999", "/nowhere"]) {
    expect((await page.goto(path))!.status()).toBe(404);
    await expect(page.getByRole("link", { name: "지도에서 찾기" })).toHaveAttribute("href", "/");
  }
});

// A page that the browser has to build by itself can stay empty for a minute, waiting for its styles.
test.describe("스크립트가 돌기 전에도", () => {
  test.use({ javaScriptEnabled: false });

  for (const path of ["/school/nowhere", "/school/B999999999", "/region/99999", "/nowhere"]) {
    test(`${path}에는 지도로 가는 안내가 들어 있다`, async ({ page }) => {
      expect((await page.goto(path))!.status()).toBe(404);
      await expect(page.getByRole("link", { name: "지도에서 찾기" })).toHaveAttribute("href", "/");
    });
  }
});

test("검색 엔진은 모든 페이지의 목록을 받는다", async ({ request }) => {
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap.match(/<loc>/g)).toHaveLength(1 + 14 + 781);
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toMatch(/Disallow: \/api\//);
  expect(robots).toMatch(/Sitemap: https?:\/\/.*\/sitemap\.xml/);
});

test("줄이 바뀌어도 숫자는 쉼표에서 나뉘지 않는다", async ({ page }) => {
  for (const path of ["/region/52110", "/region/52130"]) {
    await page.goto(path);
    for (let width = 320; width <= 440; width += 8) {
      await page.setViewportSize({ width, height: 700 });
      expect(await page.evaluate(() => {
        const broken: string[] = [], texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let text = texts.nextNode() as Text | null; text; text = texts.nextNode() as Text | null) {
          for (const { 0: number, index } of text.data.matchAll(/\d{1,3}(,\d{3})+/g)) {
            const range = document.createRange();
            range.setStart(text, index);
            range.setEnd(text, index + number.length);
            const lines = new Set([...range.getClientRects()].filter((part) => part.width > 0).map((part) => Math.round(part.top)));
            if (lines.size > 1) broken.push(`${number} in "${text.data}"`);
          }
        }
        return broken;
      }), `${path} at ${width}px`).toEqual([]);
    }
  }
});

test("학년 막대와 그 설명은 같은 색이다", async ({ page }) => {
  await page.goto("/region/52110");
  const colours = await page.locator(".sheet-grades").evaluate((chart) => ["p span span", ".grade-bar"].map((part) => getComputedStyle(chart.querySelector(part)!).backgroundColor));
  expect(colours[0]).toBe(colours[1]);
});

for (const width of [360, 390, 768, 1024]) {
  test(`${width}px에서 옆으로 넘치지 않는다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    // A long name, a place at the left edge, the most rows, and few of everything.
    for (const path of ["/school/B000013034", "/school/closed-eocheongdo", "/region/52110", "/region/52730"]) {
      await page.goto(path);
      const sizes = await page.evaluate(() => {
        const table = document.querySelector("table")!;
        return { page: document.documentElement.scrollWidth, table: table.scrollWidth - table.clientWidth,
          // Numbers of neighbouring years may not run into each other.
          gap: Math.min(...[...table.querySelectorAll("tr")].flatMap((row) => {
            // A dash stands for "자료 없음", which only screen readers get, in letters that take no room.
            const boxes = [...row.querySelectorAll("td, th span")].map((cell) => { const range = document.createRange(); range.selectNodeContents(cell.querySelector("[aria-hidden]") ?? cell); return range.getBoundingClientRect(); }).filter(({ width: wide }) => wide > 0);
            return boxes.slice(1).map((box, i) => box.left - boxes[i].right);
          })) };
      });
      expect(sizes.page, path).toBeLessThanOrEqual(width);
      expect(sizes.table, path).toBeLessThanOrEqual(0);
      expect(sizes.gap, path).toBeGreaterThan(2);
      const name = await page.getByRole("heading", { level: 1 }).boundingBox();
      expect(name!.x + name!.width, path).toBeLessThanOrEqual(width);
    }
  });
}
