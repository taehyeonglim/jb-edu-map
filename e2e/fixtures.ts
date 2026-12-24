import { test as base, expect, type Page } from "@playwright/test";

// A minimal valid 1x1 PNG (68 bytes, signature-verified) — stands in for
// every real VWorld WMTS tile response below. Real VWorld tiles are
// publicly reachable with no key validation at the CORS layer (bad keys
// return 200 + an XML ExceptionReport, not a 4xx — see task-C-brief.md's
// "검증된 사실"), but e2e should never depend on the network OR on
// `.env.local`'s real key existing in whatever environment runs this suite.
const PNG_1X1_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const PNG_1X1 = Buffer.from(PNG_1X1_BASE64, "base64");

// `world` in an address, which only test builds read: `world=0` is the raised map without the lights, as in a
// browser without a graphics chip. A test that looks at the columns, the density or the dots of that map has to say
// so, since Firefox and WebKit do use the graphics chip here. `world=gl` switches the lights on everywhere.

/** Where the app asks VWorld for buildings. */
export const BUILDINGS = "**/api.vworld.kr/req/data**";
/** VWorld's answer to such a question: a script that calls the function named in the address (src/lib/buildings/frame.ts). */
export function buildingsAnswer(address: string, features: object[] = []) {
  const count = String(features.length);
  const response = features.length
    ? { status: "OK", record: { total: count, current: count }, page: { total: "1", current: "1", size: "1000" }, result: { featureCollection: { type: "FeatureCollection", features } } }
    : { status: "NOT_FOUND" };
  return {
    contentType: "application/javascript;charset=UTF-8",
    body: `${new URL(address).searchParams.get("callback")}(${JSON.stringify({ response })})`,
  };
}

/** Stub VWorld so browser tests do not depend on its availability or on keys. The route added last is asked first. */
export const test = base.extend<{ offlineCopy: boolean }>({
  /** Lets the app's service worker in. Requests that go through it escape `page.route`. */
  offlineCopy: [false, { option: true }],
  page: async ({ page, offlineCopy }, use) => {
    // Playwright's own `serviceWorkers: "block"` does this in every frame. In the closed frame that brings the
    // buildings (src/lib/buildings/frame.ts) it can only fail, and the page would seem to have an error.
    if (!offlineCopy) await page.addInitScript(() => {
      if (self === top && navigator.serviceWorker) navigator.serviceWorker.register = () => new Promise(() => {});
    });
    await page.route("**/api.vworld.kr/**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "image/png",
        headers: { "access-control-allow-origin": "*" },
        body: PNG_1X1,
      }),
    );
    await page.route(BUILDINGS, (route) => route.fulfill(buildingsAnswer(route.request().url())));
    // Playwright's own fixture-callback convention — this `use` is the
    // fixture-teardown callback (Playwright's `TestFixture` param), not a
    // React hook; eslint-plugin-react-hooks flags it purely because of the
    // name.
    // eslint-disable-next-line react-hooks/rules-of-hooks
    await use(page);
  },
});

export { expect };

/** macOS WebKit needs Option-Tab to include native buttons in its default
 * keyboard traversal; do not change the user's system keyboard preferences.
 * https://support.apple.com/guide/safari/cpsh003/mac
 */
export function tabKey(page: Page): "Alt+Tab" | "Tab" {
  return process.platform === "darwin" && page.context().browser()?.browserType().name() === "webkit"
    ? "Alt+Tab" : "Tab";
}

/**
 * Diagnostic screenshot for local runs only. On CI (headless Chromium on
 * swiftshader software GL) a full-page WebGL capture costs ~10 s each —
 * trace analysis of run 35578948946 showed two of them consuming 20–22 s of
 * a test's 30 s budget, which is what actually made select-region flake
 * (not the Escape assertion). CI already keeps `screenshot: "only-on-failure"`
 * and records a trace from the first retry onward (playwright.config.ts
 * `trace: "on-first-retry"`), so nothing is lost there.
 */
export async function docShot(page: Page, name: string): Promise<void> {
  if (process.env.CI) return;
  await page.screenshot({ path: `test-results/${name}.png` });
}

/** Panels/settings now start collapsed to give the thematic map room. */
export async function openPanel(page: Page) {
  await expect(page.locator('[data-map-ready="true"]')).toBeAttached({ timeout: 20000 });
  if (await page.locator('aside[aria-label="학교 탐색 및 시군 통계"]').isVisible()) return;
  const opener = page.getByRole("button", { name: "학교·통계", exact: true });
  if (await opener.isVisible()) await opener.click();
}
export async function openMapSettings(page: Page) {
  const summary = page.locator("summary").filter({ hasText: "지도 설정" });
  if (await summary.locator("..").evaluate(el => el.hasAttribute("open"))) return;
  await expect(summary).toBeVisible();
  if (!(await summary.locator("..").getAttribute("open"))) {
    // Boolean open attributes serialize as an empty string; use DOM presence.
    if (!(await summary.locator("..").evaluate(el => el.hasAttribute("open")))) await summary.click();
  }
}
