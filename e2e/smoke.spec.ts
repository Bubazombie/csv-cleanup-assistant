import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const wcag22AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

test("home page loads with its heading and no WCAG 2.2 A or AA violations", async ({
  page,
}) => {
  await page.goto("/");

  await expect(
    page.getByRole("heading", { level: 1, name: "CSV Cleanup Assistant" }),
  ).toBeVisible();

  const results = await new AxeBuilder({ page }).withTags(wcag22AA).analyze();
  expect(results.violations).toEqual([]);
});
