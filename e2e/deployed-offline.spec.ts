import { test, expect } from "@playwright/test";

// The folders of a deployed build are not those of a local one, so only the deployed site can show that its copy is whole.
test.use({ serviceWorkers: "allow" });

test("deployed site opens from its copy when the connection is gone", async ({ page, context }) => {
  const site = process.env.DEPLOYMENT_URL;
  test.skip(!site, "Requires a deployed site URL");
  test.setTimeout(120000);
  await page.goto(`${site}/`);
  await expect(page.locator('[data-labels-ready="true"]')).toBeAttached({ timeout: 30000 });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 60000 }).toBe(true);

  await context.setOffline(true);
  await page.goto(`${site}/?region=52110&year=2022`);
  await expect(page.locator('[data-labels-ready="true"]')).toBeAttached({ timeout: 30000 });
  await expect(page.getByTestId("topbar-reference-date")).toHaveText("기준 2022-04-01");
  await expect(page.getByRole("status").filter({ hasText: "오프라인입니다" })).toBeVisible();
});
