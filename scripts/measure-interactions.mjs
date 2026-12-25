import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

// Use a locally running server with NEXT_PUBLIC_E2E=1. External tiles are
// deterministic fixtures; this measures UI readiness, not VWorld latency/FPS.
const url = process.env.MEASURE_URL ?? "http://localhost:3100";
const output = process.env.MEASURE_OUTPUT ?? "test-results/performance.json";
// MEASURE_GPU=1 uses this computer's own GPU and adds how smoothly the map moves.
// The default software renderer says nothing about that, and never opens the light screen.
const gpu = process.env.MEASURE_GPU === "1";
const browser = await chromium.launch(
  gpu
    ? {
        channel: "chromium",
        // The last one keeps the frame that brings the buildings within reach of page.route below.
        args: ["--enable-gpu", "--enable-unsafe-webgpu", "--ignore-gpu-blocklist", "--disable-site-isolation-trials"],
      }
    : {},
);
const runs = [];
const motion = [];

/** A copy for offline use would be downloaded in the middle of a measurement. */
const serviceWorkers = "block";

/** Bytes sent so far. They are compressed: a server that compresses better sends less. */
const sentBytes = (page) =>
  page.evaluate(() => {
    const sum = (part) =>
      performance
        .getEntriesByType("resource")
        .filter((r) => part.test(new URL(r.name).pathname))
        .reduce((total, r) => total + r.encodedBodySize, 0);
    return {
      // Vercel has one more folder: /_next/static/immutable/chunks/.
      scripts: sum(/^\/_next\/static\/(immutable\/)?chunks\//),
      data: sum(/^\/data\//),
      scene: sum(/^\/world\//),
    };
  });

/**
 * When the lights are there and what had to be downloaded for them, frame intervals while the
 * map is dragged and the years play, and what is drawn at rest. `cpuSlowdown` stands in for the
 * slower processor of a phone. The graphics chip is still this computer's own.
 */
async function measureMotion({
  viewport,
  deviceScaleFactor = 1,
  cpuSlowdown = 1,
}) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor,
    serviceWorkers,
  });
  const page = await context.newPage();
  const devtools = await context.newCDPSession(page);
  await devtools.send("Emulation.setCPUThrottlingRate", { rate: cpuSlowdown });
  const start = performance.now();
  await page.goto(`${url}/?scene=city`);
  await page
    .locator('#school-map[data-labels-ready="true"]')
    .waitFor({ timeout: 60000 });
  const sentForMap = await sentBytes(page);
  // The light screen reports its own first frame; without it the map is ready already.
  const world = await page
    .waitForFunction(
      () => {
        const state = document.getElementById("school-map").dataset.world;
        return state === "loading" ? null : state;
      },
      null,
      { timeout: 15000 },
    )
    .then(
      (state) => state.jsonValue(),
      () => "none",
    );
  const lightsReadyMs = ["none", "off"].includes(world)
    ? null
    : Math.round(performance.now() - start);
  await page.waitForTimeout(5000);
  const sentInAll = await sentBytes(page);
  const restingDraws = await page.evaluate(async () => {
    const deck = window.__jbmap.deck;
    const original = deck.props.onAfterRender;
    let draws = 0;
    deck.setProps({
      onAfterRender: (...args) => {
        draws++;
        original?.(...args);
      },
    });
    // Setting a prop may ask for one frame of its own.
    await new Promise((resolve) => setTimeout(resolve, 300));
    draws = 0;
    await new Promise((resolve) => setTimeout(resolve, 3000));
    deck.setProps({ onAfterRender: original });
    return draws;
  });
  const frames = async (action) => {
    await page.evaluate(() => {
      const times = (window.__frames = []);
      const note = (now) => {
        times.push(now);
        if (window.__frames === times) requestAnimationFrame(note);
      };
      requestAnimationFrame(note);
    });
    await action();
    const intervals = await page.evaluate(() => {
      const times = window.__frames;
      window.__frames = null;
      return times.slice(1).map((time, i) => time - times[i]);
    });
    intervals.sort((a, b) => a - b);
    const at = (share) =>
      Math.round(
        intervals[Math.min(intervals.length - 1, Math.floor(intervals.length * share))] * 10,
      ) / 10;
    return { frames: intervals.length, p50Ms: at(0.5), p95Ms: at(0.95), maxMs: at(1) };
  };
  const [x, y] = [viewport.width / 2, viewport.height * 0.45];
  const drag = await frames(async () => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let step = 0; step < 150; step++) {
      await page.mouse.move(x + Math.sin(step / 12) * 140, y + Math.cos(step / 17) * 60);
      await page.waitForTimeout(16);
    }
    await page.mouse.up();
  });
  await page.waitForTimeout(1500);
  const play = page.getByRole("button", { name: /부터 재생$/ });
  const years = (await play.count())
    ? await frames(async () => {
        await play.click();
        await page.waitForTimeout(1000);
        await play.waitFor({ timeout: 30000 });
        await page.waitForTimeout(1200);
      })
    : null;
  await context.close();
  return {
    viewport,
    deviceScaleFactor,
    cpuSlowdown,
    world,
    lightsReadyMs,
    sentForMap,
    sentInAll,
    restingDraws,
    drag,
    years,
  };
}

try {
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    for (let run = 1; run <= 3; run++) {
      const context = await browser.newContext({
        viewport,
        reducedMotion: "reduce",
        serviceWorkers,
      });
      const page = await context.newPage();
      let buildingRequests = 0;
      await page.route("**/api.vworld.kr/**", (route) =>
        route.fulfill({
          contentType: "image/png",
          body: Buffer.from(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
            "base64",
          ),
        }),
      );
      // The route added last is asked first. VWorld answers with a script that calls the function named in the address.
      await page.route("**/api.vworld.kr/req/data**", (route) => {
        buildingRequests++;
        const callback = new URL(route.request().url()).searchParams.get("callback");
        const features = [
          {
            type: "Feature",
            id: "measurement-building",
            properties: { height: "18" },
            geometry: {
              type: "Polygon",
              coordinates: [
                [
                  [127.147, 35.823],
                  [127.148, 35.823],
                  [127.148, 35.824],
                  [127.147, 35.824],
                  [127.147, 35.823],
                ],
              ],
            },
          },
        ];
        const response = {
          status: "OK",
          record: { total: "1", current: "1" },
          page: { total: "1", current: "1" },
          result: { featureCollection: { type: "FeatureCollection", features } },
        };
        return route.fulfill({
          contentType: "application/javascript",
          body: `${callback}(${JSON.stringify({ response })})`,
        });
      });
      const start = performance.now();
      await page.goto(url);
      await page
        .locator('#school-map[data-map-ready="true"]')
        .waitFor({ timeout: 60000 });
      const mapReadyMs = performance.now() - start;
      await page
        .getByRole("button", { name: "학교·통계", exact: true })
        .click();
      const searchStart = performance.now();
      await page
        .getByRole("searchbox", { name: "학교명 검색" })
        .fill("전주초등학교");
      await page
        .locator('[data-testid="school-result-count"]')
        .filter({ hasText: "검색 결과 1개" })
        .waitFor();
      const searchMs = performance.now() - searchStart;
      await page
        .getByRole("button", { name: "패널 닫기", exact: true })
        .click();
      const switchStart = performance.now();
      if (viewport.width < 1024) {
        await page.getByRole("button", { name: /전체 지표/ }).click();
        await page.getByRole("radio", { name: /^교원수/ }).click();
      } else {
        const rail = page.getByRole("navigation", { name: "전체 지도 지표" });
        await rail.getByText("교원·인프라", { exact: true }).click();
        await rail.getByRole("button", { name: "교원수", exact: true }).click();
      }
      await page.waitForFunction(
        () =>
          new URL(location.href).searchParams.get("indicator") ===
          "teachers_total",
      );
      const indicatorMs = performance.now() - switchStart;
      const firstBuildings = page.waitForRequest("**/api.vworld.kr/req/data**");
      const buildingStart = performance.now();
      await page.evaluate(() => {
        const deck = window.__jbmap.deck;
        const old = deck.getViewports()[0];
        deck._onViewStateChange({
          viewId: old.id,
          interactionState: {},
          viewState: {
            longitude: 127.148,
            latitude: 35.824,
            zoom: 16,
            pitch: old.pitch,
            bearing: 0,
            minZoom: 7.5,
            maxZoom: 18,
            transitionDuration: 0,
          },
        });
      });
      await firstBuildings;
      const buildingRequestMs = performance.now() - buildingStart;
      await page.waitForFunction(() =>
        window.__jbmap.deck.props.layers
          .flat()
          .some(
            (layer) => layer?.id.startsWith("buildings-") && layer.isLoaded,
          ),
      );
      // Observe a rendered frame with loaded geometry, preserving the app's callback.
      await page.evaluate(
        () =>
          new Promise((resolve) => {
            const deck = window.__jbmap.deck;
            const original = deck.props.onAfterRender;
            deck.setProps({
              onAfterRender: (...args) => {
                deck.setProps({ onAfterRender: original });
                original?.(...args);
                resolve();
              },
            });
            deck.redraw("measurement");
          }),
      );
      const buildingReadyMs = performance.now() - buildingStart;
      const resources = await page.evaluate(() =>
        performance
          .getEntriesByType("resource")
          .filter((r) => r.name.includes("/data/"))
          .map((r) => ({
            path: new URL(r.name).pathname,
            bytes: r.decodedBodySize,
            duration: Math.round(r.duration),
          })),
      );
      const renderer = await page.evaluate(() => {
        const gl = document
          .querySelector("#deckgl-overlay")
          ?.getContext("webgl2");
        const ext = gl?.getExtension("WEBGL_debug_renderer_info");
        return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "unknown";
      });
      runs.push({
        viewport,
        run,
        mapReadyMs: Math.round(mapReadyMs),
        searchMs: Math.round(searchMs),
        indicatorMs: Math.round(indicatorMs),
        buildingRequestMs: Math.round(buildingRequestMs),
        buildingReadyMs: Math.round(buildingReadyMs),
        buildingRequests,
        dataRequests: resources.length,
        dataBytes: resources.reduce((sum, r) => sum + r.bytes, 0),
        renderer,
      });
      await context.close();
    }
    const asPhone = viewport.width < 1024 && {
      deviceScaleFactor: 3,
      cpuSlowdown: 4,
    };
    if (gpu) motion.push(await measureMotion({ viewport, ...asPhone }));
  }
  await mkdir(dirname(output), { recursive: true });
  await writeFile(
    output,
    JSON.stringify(
      {
        measuredAt: new Date().toISOString(),
        node: process.version,
        browser: browser.version(),
        url,
        note: "3 fresh browser contexts per viewport; local server; reduced motion; external tile fixtures; first run can include cold compilation. motion: one context per viewport with full motion.",
        runs,
        ...(gpu ? { motion } : {}),
      },
      null,
      2,
    ) + "\n",
  );
  console.log(JSON.stringify({ output, runs, motion }));
} finally {
  await browser.close();
}
