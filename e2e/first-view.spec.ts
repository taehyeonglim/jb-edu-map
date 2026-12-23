import type { WebMercatorViewport } from "@deck.gl/core";

import { expect, test } from "./fixtures";

// 운영 사이트에서 실제로 깨졌던 창 크기들. 기본 E2E 창(1600×900) 하나만으로는
// "전북이 헤더 뒤로 밀린 채 열리는" 문제를 잡지 못했다.
const SCREENS = [
  { width: 1280, height: 720, share: 0.55 },
  { width: 1454, height: 734, share: 0.5 },
  { width: 1440, height: 900, share: 0.58 },
  { width: 1920, height: 1080, share: 0.6 },
  { width: 390, height: 844, share: 0.72 },
  // 눕힌 휴대폰: 머리글과 아래 막대를 한 줄씩으로 줄여 지도 자리를 낸다.
  { width: 844, height: 390, share: 0.38 },
  { width: 667, height: 375, share: 0.45 },
];

for (const { width, height, share } of SCREENS) {
  test(`첫 화면 ${width}×${height}: 전북 전체가 보이고 "전체보기"와 같은 자리다`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/?world=0");
    await expect(page.locator('[data-labels-ready="true"]')).toBeAttached({ timeout: 20000 });

    const camera = () =>
      page.evaluate(() => {
        const { longitude, latitude, zoom, pitch } = window.__jbmap!.deck.getViewports()[0] as WebMercatorViewport;
        return { longitude, latitude, zoom, pitch };
      });
    const province = await page.evaluate(async () => {
      const { features } = (await (await fetch("/data/regions.geojson")).json()) as GeoJSON.FeatureCollection<
        GeoJSON.Polygon | GeoJSON.MultiPolygon
      >;
      const map = document.querySelector("#school-map")!.getBoundingClientRect();
      const viewport = window.__jbmap!.deck.getViewports()[0];
      const legend = document.querySelector('[data-map-obstacle="legend"]')!.getBoundingClientRect();
      const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity, behindLegend: 0 };
      for (const { geometry } of features)
        for (const polygon of geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates)
          for (const point of polygon[0]) {
            const [x, y] = viewport.project(point);
            box.left = Math.min(box.left, map.left + x);
            box.right = Math.max(box.right, map.left + x);
            box.top = Math.min(box.top, map.top + y);
            box.bottom = Math.max(box.bottom, map.top + y);
            if (map.left + x > legend.left && map.top + y > legend.top) box.behindLegend++;
          }
      return box;
    });
    const header = (await page.locator('[data-map-obstacle="header"]').boundingBox())!;

    expect(province.left).toBeGreaterThanOrEqual(0);
    expect(province.right).toBeLessThanOrEqual(width);
    expect(province.top).toBeGreaterThanOrEqual(header.y + header.height);
    expect(province.bottom).toBeLessThanOrEqual(height);
    expect(province.behindLegend, "범례 뒤로 들어간 경계점").toBe(0);
    expect((province.right - province.left) / width).toBeGreaterThan(share);

    const first = await camera();
    await page.getByRole("button", { name: "전체보기", exact: true }).click();
    const reset = await camera();
    for (const key of ["longitude", "latitude", "zoom", "pitch"] as const) expect(reset[key]).toBeCloseTo(first[key], 4);
  });
}

test("지도를 건드리지 않았으면 창 크기를 바꿔도 전북 전체를 다시 맞추고, 움직였으면 그대로 둔다", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.locator('[data-labels-ready="true"]')).toBeAttached({ timeout: 20000 });
  const zoom = () => page.evaluate(() => (window.__jbmap!.deck.getViewports()[0] as WebMercatorViewport).zoom);
  const wide = await zoom();

  await page.setViewportSize({ width: 1100, height: 720 });
  await expect.poll(zoom).toBeLessThan(wide - 0.2);

  const map = page.locator("#deckgl-overlay");
  await map.hover({ position: { x: 420, y: 420 } });
  await page.mouse.wheel(0, -600);
  await expect.poll(zoom).toBeGreaterThan(wide);
  await page.waitForTimeout(600);
  const moved = await zoom();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(400);
  expect(await zoom()).toBeCloseTo(moved, 3);
});

// 범례가 뒤늦게 커지거나 줄면 그 크기로 맞춘 지도도 열리자마자 튄다.
for (const [name, url] of [
  ["전체 화면", "/"],
  ["학교 링크", "/?scene=flat&region=52110&school=B000005959"],
]) {
  test(`범례는 처음 보일 때부터 같은 크기다: ${name}`, async ({ page }) => {
    await page.addInitScript(() => {
      const heights: number[] = [];
      (window as unknown as { legendHeights: number[] }).legendHeights = heights;
      const watch = () => {
        const legend = document.querySelector('[data-map-obstacle="legend"]');
        if (legend) heights.push(legend.getBoundingClientRect().height);
        requestAnimationFrame(watch);
      };
      requestAnimationFrame(watch);
    });
    await page.goto(url);
    await expect(page.locator('[data-labels-ready="true"]')).toBeAttached({ timeout: 20000 });
    const heights = await page.evaluate(() => (window as unknown as { legendHeights: number[] }).legendHeights);
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(8);
  });
}

test("첫 프레임이 늦는 기기에서도 히트맵이 지도 위에 보인다", async ({ page }) => {
  await page.addInitScript(() => {
    // 느린 기기에서는 GPU 확인이 첫 프레임보다 먼저 끝나 히트맵이 첫 프레임부터
    // 들어간다. 첫 프레임을 WebGL 준비 0.7초 뒤로 미뤄 그 순서를 만든다.
    let opensAt = Infinity;
    const { getContext } = HTMLCanvasElement.prototype;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
      if (args[0] === "webgl2") opensAt = Math.min(opensAt, performance.now() + 700);
      return Reflect.apply(getContext, this, args);
    } as typeof getContext;
    const request = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => {
      const wait = (): number => (performance.now() < opensAt ? window.setTimeout(wait, 20) : request(callback));
      return wait();
    };
  });
  await page.goto("/?world=0");
  await expect(page.locator('[data-labels-ready="true"]')).toBeAttached({ timeout: 20000 });
  const glowingShare = await page.evaluate(() => {
    const map = document.querySelector<HTMLCanvasElement>("#deckgl-overlay")!;
    window.__jbmap!.deck.redraw("read pixels");
    const copy = Object.assign(document.createElement("canvas"), { width: map.width, height: map.height });
    const context = copy.getContext("2d")!;
    context.drawImage(map, 0, 0);
    const { data } = context.getImageData(0, 0, copy.width, copy.height);
    let glowing = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i + 1] > 70 && data[i + 1] > data[i] * 1.8) glowing++;
    return glowing / (data.length / 4);
  });
  // 점만 있으면 약 1%, 히트맵이 있으면 그 몇 배다.
  expect(glowingShare).toBeGreaterThan(0.04);
});
