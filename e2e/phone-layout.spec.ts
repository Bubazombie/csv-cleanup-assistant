import { expect, test } from "@playwright/test";

import { expectAccessible, openSampleReview } from "./helpers";

test("on a phone, the issues and the table take turns", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "The pane switch exists below 768 px.");
  await openSampleReview(page);
  const view = page.getByRole("group", { name: "View" });
  const issues = view.getByRole("button", { name: /^Issues/ });
  const table = view.getByRole("button", { name: "Table" });
  const panel = page.getByRole("complementary", { name: "Review" });
  const data = page.getByRole("region", { name: "Data" });

  await expect(issues).toHaveAttribute("aria-pressed", "true");
  await expect(panel).toBeVisible();
  await expect(data).toBeHidden();
  await expectAccessible(page);

  await table.click();
  await expect(table).toHaveAttribute("aria-pressed", "true");
  await expect(data).toBeVisible();
  await expect(panel).toBeHidden();
  await expectAccessible(page);

  const mark = data.getByRole("button", { name: /^Line 29, bedrooms:/ });
  await mark.click();
  await expect(issues).toHaveAttribute("aria-pressed", "true");
  await expect(panel).toBeVisible();
  const item = panel
    .getByRole("listitem")
    .filter({ has: page.getByRole("button", { name: "Line 29, bedrooms" }) });
  await expect(item).toHaveClass(/bg-selected/);

  const accept = panel.getByRole("button", { name: "Accept" }).first();
  const box = await accept.boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(44);
});
