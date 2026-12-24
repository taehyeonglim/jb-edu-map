import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./fixtures";

const ready = (page: Page) => expect(page.locator('[data-labels-ready="true"]')).toBeAttached({ timeout: 20000 });
const dialog = (page: Page) => page.getByRole("dialog", { name: "지도 저장" });
const open = async (page: Page) => {
  // With the keyboard: Safari does not focus a button that is clicked, so there would be nothing to go back to.
  await page.getByRole("button", { name: "지도 저장", exact: true }).press("Enter");
  await expect(dialog(page).getByRole("img")).toBeVisible({ timeout: 25000 });
};
/** Magenta. Under the wash of the night map it is still a violet that nothing else has. */
const TILE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4z/AfAAQAAf93FxdGAAAAAElFTkSuQmCC", "base64");

/** The size of a picture, how much of it has the colour of the tiles, and how many colours the part around Jeonju has. */
const look = async (page: Page, url?: string) => {
  const source = url ?? `data:image/png;base64,${(await page.screenshot()).toString("base64")}`;
  return page.evaluate(async (source) => {
    const image = Object.assign(new Image(), { src: source });
    await image.decode();
    const canvas = document.createElement("canvas");
    const width = canvas.width = image.naturalWidth, height = canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, width, height);
    const viewport = window.__jbmap!.deck.getViewports()[0], scale = width / viewport.width;
    const [x, y] = viewport.project([127.11, 35.83]).map((side) => side * scale), near = 60 * scale;
    let tiles = 0;
    const colours = new Set<number>();
    for (let i = 0; i < data.length; i += 4) {
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
      if (r > g + 20 && b > g + 20) tiles++;
      const px = (i / 4) % width, py = Math.floor(i / 4 / width);
      if (Math.abs(px - x) < near && Math.abs(py - y) < near) colours.add(((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3));
    }
    return { size: [width, height], tiles: tiles / (width * height), colours: colours.size };
  }, source);
};

test("저장한 그림에는 보이는 지도와 출처가 남고, 배경지도는 빠졌다가 화면으로 돌아온다", async ({ page }) => {
  await page.route("**/api.vworld.kr/req/wmts/**", (route) => route.fulfill({ contentType: "image/png", headers: { "access-control-allow-origin": "*" }, body: TILE }));
  await page.goto("/?scene=flat&region=52110");
  await ready(page);
  await expect.poll(async () => (await look(page)).tiles).toBeGreaterThan(0.2);
  const canvas = () => page.evaluate(() => { const { width, height } = document.querySelector<HTMLCanvasElement>("#deckgl-overlay")!; return [width, height]; });
  const before = await canvas();

  await open(page);
  const picture = dialog(page).getByRole("img", { name: "학생수, 전주시 70,444명, 2026-04-01 기준" });
  const saved = await look(page, (await picture.getAttribute("src"))!);
  const { width, height } = page.viewportSize()!;
  expect(saved.size).toEqual([width * 2, height * 2]);
  expect(saved.tiles).toBe(0);
  expect(saved.colours).toBeGreaterThan(30);

  const [file] = await Promise.all([page.waitForEvent("download"), dialog(page).getByRole("button", { name: "이미지 저장" }).click()]);
  // WebKit on a Mac hands over the name with its syllables taken apart.
  expect(file.suggestedFilename().normalize("NFC")).toBe("전북교육지도_학생수_전주시_2026.png");
  await expect(dialog(page).getByRole("status")).toHaveText("이미지를 저장했습니다.");

  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByRole("button", { name: "지도 저장", exact: true })).toBeFocused();
  await expect.poll(async () => (await look(page)).tiles).toBeGreaterThan(0.2);
  expect(await canvas()).toEqual(before);
});

test("빛 화면의 그림에는 땅과 빛이 함께 담긴다", async ({ page }) => {
  // A CPU draws every frame of this one, so it is kept small.
  test.slow();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 800, height: 600 });
  await page.goto("/?world=gl");
  await expect(page.locator("#school-map")).toHaveAttribute("data-world", "webgl2", { timeout: 60000 });
  await ready(page);
  await open(page);
  const { size, colours } = await look(page, (await dialog(page).getByRole("img").getAttribute("src"))!);
  expect(size).toEqual([1600, 1200]);
  expect(colours).toBeGreaterThan(100);
});

test("연도 영상은 2022년부터 2026년까지 담고, 끝나면 보던 연도로 돌아온다", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 800, height: 600 });
  await page.goto("/?scene=flat&year=2024");
  await ready(page);
  await open(page);
  const make = dialog(page).getByRole("button", { name: "영상 만들기" });
  test.skip(await make.isDisabled(), "이 브라우저는 영상을 만들지 못한다");
  await make.click();
  await expect(dialog(page).getByRole("status")).toHaveText("영상 만드는 중 · 2022년");
  const film = dialog(page).getByLabel("학생수, 전북, 2022년부터 2026년까지");
  await expect(film).toBeVisible({ timeout: 40000 });
  await expect(page).toHaveURL(/year=2024/);

  const { size, length, changed } = await film.evaluate(async (video: HTMLVideoElement) => {
    video.pause();
    video.loop = false; // or WebKit goes back to the start when it is sent past the end
    const goTo = async (time: number) => {
      const there = new Promise((resolve) => video.addEventListener("seeked", resolve, { once: true }));
      video.currentTime = time;
      await there;
    };
    /** The big year on the frame that is showing. */
    const year = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 500;
      canvas.height = 260;
      const context = canvas.getContext("2d")!;
      context.drawImage(video, 0, 0);
      return context.getImageData(0, 0, 500, 260).data;
    };
    await goTo(0.5);
    const first = year();
    await goTo(1e6);
    const length = video.currentTime;
    let changed = 0;
    // A busy computer says that it has got there before it shows the frame.
    for (const end = performance.now() + 5000; changed <= 300 && performance.now() < end;) {
      await new Promise(requestAnimationFrame);
      const last = year();
      changed = first.filter((value, i) => Math.abs(value - last[i]) > 100).length;
    }
    return { size: [video.videoWidth, video.videoHeight], length, changed };
  });
  expect(size).toEqual([1600, 1200]);
  // 11 seconds, and more where the device needs longer for a year.
  expect(length).toBeGreaterThan(9);
  expect(length).toBeLessThan(30);
  expect(changed).toBeGreaterThan(300);
});

test("저장 창의 버튼은 작은 화면에서도 모두 보인다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?scene=flat");
  await ready(page);
  await open(page);
  for (const [width, height] of [[390, 844], [360, 640], [844, 390], [1024, 768]]) {
    await page.setViewportSize({ width, height });
    for (const name of ["닫기", "이미지 저장", "영상 만들기"]) await expect(dialog(page).getByRole("button", { name, exact: true }), `${width}×${height}`).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

for (const [width, height] of [[1440, 900], [390, 844], [844, 390]]) {
  test(`${width}×${height}에서 그림이 가운데 나오고, 그때 지도 저장의 버튼은 움직이지 않는다`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/?world=0");
    await ready(page);
    // The place of the first button in every frame, without the movement with which the window itself opens.
    const places = await page.evaluateHandle(() => {
      const places = new Set<number>();
      (function look() {
        const button = document.querySelector<HTMLElement>(".cyber-save-actions button"), window = button?.closest("dialog");
        if (button && window) places.add(window.offsetTop + button.offsetTop);
        requestAnimationFrame(look);
      })();
      return places;
    });
    await open(page);
    await expect.poll(() => dialog(page).getByRole("img").evaluate((image) => image.clientHeight)).toBeGreaterThan(100);
    expect(await places.evaluate((places) => [...places])).toHaveLength(1);
    const middle = async (part: Locator) => { const box = (await part.boundingBox())!; return box.x + box.width / 2; };
    expect(Math.abs(await middle(dialog(page).getByRole("img")) - await middle(dialog(page)))).toBeLessThan(1);
  });
}
