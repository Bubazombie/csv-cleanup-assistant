import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page } from "@playwright/test";

export const WCAG_22_AA = [
  "wcag2a",
  "wcag2aa",
  "wcag21a",
  "wcag21aa",
  "wcag22aa",
];

/** Checks the page as it is now against the WCAG 2.2 A and AA rules. */
export async function expectAccessible(page: Page) {
  // Entrance animations fade content in; axe must see final colors.
  await page.waitForTimeout(300);
  const results = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  expect(results.violations).toEqual([]);
}

export const START_HEADING = "Proofread a CSV before anyone relies on it.";

/** Opens the sample, checks it and waits until every AI check is done. */
export async function openSampleReview(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Open the sample file" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "listings.csv" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Check this file" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Review" }),
  ).toBeVisible();
  await expect(page.getByText(/^AI checks done\./)).toBeVisible();
}

export function issueList(page: Page): Locator {
  return page
    .getByRole("complementary", { name: "Review" })
    .getByRole("list")
    .last();
}

/** The list item whose title is exactly the given text. */
export function issueItem(page: Page, title: string): Locator {
  return issueList(page)
    .getByRole("listitem")
    .filter({ has: page.getByRole("button", { name: title, exact: true }) });
}

/**
 * Moves focus with Tab, or Shift+Tab when the target comes earlier in the page, until the
 * target has it. Only the keyboard moves focus.
 */
export async function tabTo(page: Page, target: Locator, limit = 300) {
  await expect(target).toHaveCount(1);
  const backwards = await target.evaluate((element) => {
    const active = document.activeElement;
    return (
      active !== null &&
      active !== document.body &&
      (element.compareDocumentPosition(active) &
        Node.DOCUMENT_POSITION_FOLLOWING) !==
        0
    );
  });
  for (let step = 0; step < limit; step += 1) {
    if (await target.evaluate((element) => element === document.activeElement))
      return;
    await page.keyboard.press(backwards ? "Shift+Tab" : "Tab");
  }
  throw new Error("The target could not be reached with Tab");
}
