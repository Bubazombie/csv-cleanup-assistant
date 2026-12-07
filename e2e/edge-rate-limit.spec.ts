import { expect, test } from "@playwright/test";

import { expectAccessible } from "./helpers";

const MESSAGE =
  "Too many checks were run from your network in the last few minutes. Wait a few minutes, then try again.";

test("a check turned away by the edge rate limit says to wait, with Try again", async ({
  page,
}) => {
  // Stands in for the hosting firewall, which answers 429 in its own format before the app.
  await page.route("**/api/analysis/**", (route) =>
    route.fulfill({
      status: 429,
      contentType: "text/html",
      body: "<!doctype html><title>429</title><p>Too Many Requests</p>",
    }),
  );

  await page.goto("/");
  await page.getByRole("button", { name: "Open the sample file" }).click();
  await page.getByRole("button", { name: "Check this file" }).click();

  const checks = page.getByRole("list", { name: "AI checks" });
  await expect(
    checks.getByRole("listitem").filter({ hasText: "Variants" }),
  ).toContainText(MESSAGE);
  await expect(
    page.getByRole("button", { name: "Try again: Variants check" }),
  ).toBeVisible();
  await expect(page.getByText("Reload the page and try again")).toHaveCount(0);
  await expectAccessible(page);
});
