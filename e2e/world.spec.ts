import { WebMercatorViewport } from "@deck.gl/core";
import type { Page } from "@playwright/test";

import { isSoftwareRenderer } from "@/components/world/capability";
import { pillarOnScreen } from "@/components/world/scale";
import { expect, test } from "./fixtures";

// These browsers draw on the CPU, where a frame of the city of lights takes long: one still picture per state is enough.
test.use({ contextOptions: { reducedMotion: "reduce" } });
test.slow();

const map = (page: Page) => page.locator("#school-map");
const lights = (page: Page) => page.locator("#world-canvas");
const ready = (page: Page) => expect(page.locator('[data-labels-ready="true"]')).toBeAttached({ timeout: 20000 });
/** Test builds may switch the lights on where the app itself would not. */
async function openWorld(page: Page, query = "") {
  await page.goto(`/?world=gl${query}`);
  await expect(map(page)).toHaveAttribute("data-world", "webgl2", { timeout: 60000 });
}

test("그래픽 칩이 없는 브라우저에는 지금까지의 지도를 보여준다", async ({ page }) => {
  await page.goto("/");
  await ready(page);
  const renderer = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2")!, info = gl.getExtension("WEBGL_debug_renderer_info");
    return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  });
  test.skip(!isSoftwareRenderer(renderer), `이 브라우저는 그래픽 칩을 쓴다: ${renderer}`);
  await expect(map(page)).toHaveAttribute("data-world", "off");
  await expect(lights(page)).toHaveCount(0);
});

test("학생 한 명마다 빛 하나가 켜지고, 연도와 지표를 바꾸면 빛도 바뀐다", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("pageerror", (error) => errors.push(error.message));
  await openWorld(page);
  await expect(lights(page)).toHaveAttribute("data-lights", "165958");
  const legend = page.getByTestId("metric-legend");
  await expect(legend).toContainText("빛 하나 = 학생 1명");
  await expect(page.getByTestId("light-turnover")).toContainText("꺼진 빛 31,183 · 켜진 빛 7,377");

  await page.getByRole("group", { name: "조사 연도" }).getByRole("radio", { name: /^2022년/ }).click();
  await expect(lights(page)).toHaveAttribute("data-lights", "189764");

  await page.getByRole("navigation", { name: "전체 지도 지표" }).getByRole("button", { name: "학급당 학생수", exact: true }).click();
  await expect(lights(page)).toHaveAttribute("data-lights", "0");
  await expect(legend).toContainText("학교 단위 · 기둥");
  expect(errors).toEqual([]);
});

test("빛이 오기 전에는 학교 자리를 점으로 보여준다", async ({ page }) => {
  let answer = () => {};
  const asked = new Promise<void>((resolve) => { answer = resolve; });
  await page.route("**/world/world.json", async (route) => { await asked; await route.continue(); });
  /** How strongly the dot of a school with students is drawn, and which school. */
  const dot = () => page.evaluate(() => {
    type Dots = { id: string; props: { data: { students: number }[]; getFillColor: (school: object) => number[] } };
    const { props } = (window.__jbmap!.deck.props.layers as (Dots | null)[]).find((layer) => layer?.id === "schools")!;
    return props.getFillColor(props.data.find(({ students }) => students > 0)!)[3];
  });
  await page.goto("/?world=gl");
  await ready(page);
  await expect(map(page)).toHaveAttribute("data-world", "loading");
  expect(await dot()).toBeGreaterThan(200);
  answer();
  await expect(map(page)).toHaveAttribute("data-world", "webgl2", { timeout: 60000 });
  // From far away the light says where the school is.
  await expect.poll(dot).toBe(0);

  // Back from the flat map the scene is built once more.
  await map(page).evaluate((element) => {
    const states: string[] = [];
    new MutationObserver(() => { states.push((element as HTMLElement).dataset.world!); element.setAttribute("data-states", states.join(" ")); }).observe(element, { attributeFilter: ["data-world"] });
  });
  await page.getByRole("radio", { name: "평면 지도" }).click();
  await expect(map(page)).toHaveAttribute("data-states", "off");
  await page.getByRole("radio", { name: "입체 지도" }).click();
  await expect(map(page)).toHaveAttribute("data-states", "off loading webgl2", { timeout: 60000 });
});

test("걸러 보는 동안에는 모든 학교의 꺼진 빛 수를 적지 않는다", async ({ page }) => {
  await openWorld(page, "&schoolLevel=elem");
  await expect(page.getByTestId("metric-legend")).toContainText("빛 하나 = 학생 1명");
  await expect(page.getByTestId("light-turnover")).toHaveCount(0);
});

test("빛이 아무리 많아도 하나씩 따로 그리지 않는다", async ({ page }) => {
  // For a CPU an instance costs the same with three corners as with a hundred: with one per light, a frame took more than two seconds.
  await page.addInitScript(() => {
    for (const name of ["drawArraysInstanced", "drawElementsInstanced"] as const) {
      const own = WebGL2RenderingContext.prototype[name] as (...args: number[]) => void;
      WebGL2RenderingContext.prototype[name] = function (this: WebGL2RenderingContext, ...args: number[]) {
        const seen = document.documentElement.dataset;
        seen.instances = String(Math.max(Number(seen.instances ?? 0), args.at(-1)!));
        own.apply(this, args);
      };
    }
  });
  await page.setViewportSize({ width: 800, height: 600 });
  await openWorld(page);
  await expect(lights(page)).toHaveAttribute("data-lights", "165958");
  const most = Number(await page.locator("html").getAttribute("data-instances"));
  expect(most).toBeGreaterThan(0);
  expect(most).toBeLessThan(10_000);
});

test("빛이 켜져도 지도는 처음 자리에 있다", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const camera = () => page.evaluate(() => {
    const [{ longitude, latitude, zoom }] = window.__jbmap!.deck.getViewports() as unknown as Record<string, number>[];
    return [longitude, latitude, zoom].map((value) => +value.toFixed(4));
  });
  await page.goto("/?world=gl");
  await ready(page);
  const first = await camera();
  await expect(page.getByTestId("light-turnover")).toContainText("꺼진 빛 31,183", { timeout: 60000 });
  // The button fits the province to what stands around it now.
  await page.getByRole("button", { name: "전체보기", exact: true }).click();
  await expect.poll(camera).toEqual(first);
});

test("발밑이 아니라 빛기둥의 위쪽을 눌러도 그 학교가 선택된다", async ({ page }) => {
  await openWorld(page, "&region=52110");
  const target = await page.evaluate(() => {
    const [{ width, height, longitude, latitude, zoom, pitch }] = window.__jbmap!.deck.getViewports() as unknown as Record<string, number>[];
    return { width, height, longitude, latitude, zoom, pitch };
  });
  const { schools } = await (await page.request.get("/data/schools.json")).json() as { schools: { name: string; lng: number; lat: number; students: number }[] };
  const school = schools.find(({ name }) => name === "전주화정초등학교")!;
  const { foot, top } = pillarOnScreen(new WebMercatorViewport(target), school, school.students / 1704);
  expect(foot[1] - top[1]).toBeGreaterThan(80);
  // Near the top, where no lower pillar stands in front of it.
  const at = (axis: 0 | 1) => foot[axis] + (top[axis] - foot[axis]) * 0.85;
  const box = (await page.locator("#deckgl-overlay").boundingBox())!;
  await page.mouse.click(box.x + at(0), box.y + at(1), { delay: 80 });
  await expect(page.getByTestId("school-hud")).toContainText("전주화정초등학교");
});

test("다른 시군이나 바다 위로 솟은 빛을 눌러도 그 빛의 시군이 선택된다", async ({ page }) => {
  const { schools } = await (await page.request.get("/data/schools.json")).json() as { schools: { regionCode: string; lng: number; lat: number; students: number }[] };
  for (const [code, name] of [["52130", "군산시"], ["52110", "전주시"]]) {
    await openWorld(page);
    const target = await page.evaluate(() => {
      const [{ width, height, longitude, latitude, zoom, pitch }] = window.__jbmap!.deck.getViewports() as unknown as Record<string, number>[];
      return { width, height, longitude, latitude, zoom, pitch };
    });
    const school = schools.filter(({ regionCode }) => regionCode === code).reduce((a, b) => (a.students > b.students ? a : b));
    const { foot, top } = pillarOnScreen(new WebMercatorViewport(target), school, school.students / 1704);
    const [x, y] = ([0, 1] as const).map((axis) => foot[axis] + (top[axis] - foot[axis]) * 0.85);
    // What lies behind the light there is another 시군, or none.
    expect(await page.evaluate(([x, y]) => (window.__jbmap!.deck.pickObject({ x, y, layerIds: ["regions"] })?.object as { properties: { code: string } } | undefined)?.properties.code, [x, y])).not.toBe(code);
    const box = (await page.locator("#deckgl-overlay").boundingBox())!;
    await page.mouse.move(box.x + x, box.y + y);
    await expect(page.locator(".deck-tooltip")).toContainText(name);
    await page.mouse.click(box.x + x, box.y + y, { delay: 80 });
    await expect(page).toHaveURL(new RegExp(`region=${code}`));
  }
});

test("브라우저 막대가 보이는 휴대폰에서도 고른 학교가 버튼과 출처 상자에 가리지 않는다", async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 659 });
  await openWorld(page, "&school=B000005959");
  await expect(page.getByText("건물 조회:")).toBeVisible();
  for (const [width, height] of [[393, 659], [412, 732], [360, 640]]) {
    await page.setViewportSize({ width, height });
    // What lies over the ring that marks the school on the ground.
    await expect.poll(() => page.evaluate(() => {
      const ring = document.querySelector('[data-testid="school-hud-anchor"] circle')!.getBoundingClientRect();
      return [innerWidth, ...[...document.querySelectorAll('[data-map-obstacle], [data-testid="school-hud"], .deck-widget')].filter((element) => {
        const box = element.getBoundingClientRect();
        return box.left < ring.right && box.right > ring.left && box.top < ring.bottom && box.bottom > ring.top;
      }).map((element) => element.getAttribute("data-map-obstacle") ?? element.className)];
    })).toEqual([width]);
  }
});

test("가까이 볼 때만 더 자세한 지형을 한 번 받는다", async ({ page }) => {
  let asked = 0;
  page.on("request", (request) => { if (request.url().endsWith("/world/relief-fine.avif")) asked++; });
  await openWorld(page);
  await expect(lights(page)).toHaveAttribute("data-land", "coarse");
  // Long enough for the map to count as standing still.
  await page.waitForTimeout(1500);
  expect(asked).toBe(0);

  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("combobox", { name: "찾기" }).fill("무주군");
  await page.keyboard.press("Enter");
  await expect(lights(page)).toHaveAttribute("data-land", "fine", { timeout: 60000 });
  await page.getByRole("button", { name: "전체보기", exact: true }).click();
  await page.waitForTimeout(1500);
  expect(asked).toBe(1);
});

test("자세한 지형을 받지 못해도 빛과 땅은 그대로 있다", async ({ page }) => {
  let refused = 0;
  await page.route("**/world/relief-fine.avif", (route) => { refused++; return route.abort(); });
  await openWorld(page, "&region=52730");
  await expect.poll(() => refused, { timeout: 60000 }).toBe(1);
  await page.getByRole("button", { name: "확대", exact: true }).click();
  await page.waitForTimeout(1500);
  expect(refused).toBe(1);
  await expect(lights(page)).toHaveAttribute("data-land", "coarse");
  await expect(map(page)).toHaveAttribute("data-world", "webgl2");
});

test("평면 지도와 끈 빛 화면에서는 캔버스를 만들지 않는다", async ({ page }) => {
  await page.goto("/?scene=flat&world=gl");
  await ready(page);
  await expect(map(page)).toHaveAttribute("data-world", "off");
  await expect(lights(page)).toHaveCount(0);

  await page.goto("/?world=0");
  await ready(page);
  await expect(map(page)).toHaveAttribute("data-world", "off");
  await expect(lights(page)).toHaveCount(0);
});
