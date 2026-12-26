import { test, expect } from "../../fixtures/auth.fixture";

test("keeps settings visible on the first visit to each integration", async ({
  page,
}) => {
  await page.goto("/settings");
  const nav = page.getByTestId("settings-nav");
  await expect(nav).toBeVisible();
  const visibility = await nav.evaluateHandle((element) => {
    const result = { hidden: false };
    const check = () => {
      if (!element.getClientRects().length) result.hidden = true;
      else requestAnimationFrame(check);
    };
    check();
    return result;
  });

  await page.getByTestId("settings-nav-api").click();
  await expect(page.getByTestId("api-tokens-panel")).toBeVisible();
  await page.getByTestId("settings-nav-webhooks").click();
  await expect(page.getByTestId("account-webhooks")).toBeVisible();
  expect(await visibility.evaluate((result) => result.hidden)).toBe(false);
});
