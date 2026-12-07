import { expect, test } from "@playwright/test";

import { expectAccessible, issueItem, openSampleReview } from "./helpers";

test("a saved review survives a reload and is then discarded", async ({
  page,
}) => {
  await openSampleReview(page);
  const status = issueItem(page, "Line 5, status");
  await status.getByRole("button", { name: "Accept" }).click();
  await expect(status).toContainText("Change accepted");
  // The review saves itself half a second after a change.
  await page.waitForTimeout(1500);

  await page.reload();
  const card = page.getByRole("region", {
    name: "Continue where you left off",
  });
  await expect(card).toContainText(
    /^.*listings\.csv, 1 of \d+ issues resolved\. Saved in this browser\./,
  );
  await expectAccessible(page);
  await card.getByRole("button", { name: "Continue review" }).click();
  await expect(issueItem(page, "Line 5, status")).toContainText(
    "Change accepted",
  );
  await expect(page.getByText(/^AI checks done\./)).toBeVisible();

  await page.reload();
  await page.getByRole("button", { name: "Discard" }).click();
  const confirm = page.getByRole("button", { name: "Discard it" });
  await expect(confirm).toBeFocused();
  await expectAccessible(page);
  await confirm.click();
  await expect(card).toHaveCount(0);

  await page.reload();
  await expect(
    page.getByRole("button", { name: "Open the sample file" }),
  ).toBeVisible();
  await expect(card).toHaveCount(0);
});
