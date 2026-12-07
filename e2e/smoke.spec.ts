import { expect, test } from "@playwright/test";

import { expectAccessible, START_HEADING } from "./helpers";

test("home page loads with its heading and no WCAG 2.2 A or AA violations", async ({
  page,
}) => {
  await page.goto("/");

  await expect(page).toHaveTitle("Galley");
  await expect(
    page.getByRole("heading", { level: 1, name: START_HEADING }),
  ).toBeVisible();
  await expectAccessible(page);
});
