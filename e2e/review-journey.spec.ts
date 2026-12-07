import { readFile } from "node:fs/promises";
import { expect, test, type Download } from "@playwright/test";

import {
  expectAccessible,
  issueItem,
  openSampleReview,
  START_HEADING,
  tabTo,
} from "./helpers";

async function contentOf(download: Download): Promise<string> {
  const path = await download.path();
  return readFile(path, "utf8");
}

test("the sample from start to export, with both files checked", async ({
  page,
}) => {
  await page.goto("/");
  await expectAccessible(page);

  await page.getByRole("button", { name: "Open the sample file" }).click();
  await expect(
    page.getByText("80 rows, 17 columns, 12 KB. These are the first 6 rows."),
  ).toBeVisible();
  await expectAccessible(page);

  await page.getByRole("button", { name: "Check this file" }).click();
  await expect(page.getByText(/^AI checks done\./)).toBeVisible();
  await expectAccessible(page);

  await page
    .getByRole("button", { name: /^Accept all \d+ suggested changes shown$/ })
    .click();
  await expect(issueItem(page, "Line 5, status")).toContainText(
    "Change accepted",
  );
  await expectAccessible(page);

  const downloads: Download[] = [];
  page.on("download", (download) => downloads.push(download));
  await page.getByRole("button", { name: /^Export( clean file)?$/ }).click();
  await expect.poll(() => downloads.length).toBe(2);
  const [clean, log] = downloads;
  if (clean === undefined || log === undefined) throw new Error("no files");
  expect(clean.suggestedFilename()).toBe("listings-clean.csv");
  expect(log.suggestedFilename()).toBe("listings-changes.csv");

  const sample = await readFile("public/samples/listings.csv", "utf8");
  const cleanText = await contentOf(clean);
  const logText = await contentOf(log);
  const logRows = logText.trim().split("\r\n");
  const removed = logRows.filter((row) => /^\d+,,/.test(row)).length;

  expect(logRows[0]).toBe(
    "row,column,before,after,issue_kind,source,rationale",
  );
  expect(logText).toContain("\r\n5,status,active,Active,inconsistent,rule,");
  expect(logText).toContain("\r\n11,status,ACT,Active,inconsistent,ai,");
  expect(removed).toBeGreaterThan(0);
  expect(cleanText.split("\r\n")[0]).toBe(sample.split(/\r?\n/)[0]);
  expect(cleanText.trim().split("\r\n")).toHaveLength(1 + 80 - removed);
  expect(cleanText).not.toContain(",active,");

  const toast = page.getByText(
    /^Downloaded listings-clean\.csv and listings-changes\.csv\. \d+ open issues? kept (its|their) original values?\.$/,
  );
  await expect(toast.first()).toBeVisible();
  await expectAccessible(page);

  await page.getByRole("button", { name: "Start over" }).click();
  const dialog = page.getByRole("dialog", { name: "Start over?" });
  await expect(
    dialog.getByRole("button", { name: "Keep reviewing" }),
  ).toBeFocused();
  await expectAccessible(page);
  await dialog.getByRole("button", { name: "Start over" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: START_HEADING }),
  ).toBeVisible();
});

test("a keyboard-only pass through one decision of each kind", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Keyboard navigation is checked on the desktop layout.");
  // Every Tab is a round trip to the browser, and the table's marks come first.
  test.setTimeout(180_000);
  await openSampleReview(page);

  const status = issueItem(page, "Line 5, status");
  await tabTo(page, status.getByRole("button", { name: "Accept" }));
  await page.keyboard.press("Enter");
  await expect(status).toContainText("Change accepted");
  await expect(page.locator(":focus")).toHaveText(/^Line \d+/);

  const ai = issueItem(page, "Line 11, status");
  await tabTo(page, ai.getByRole("button", { name: "Keep original" }));
  await page.keyboard.press("Enter");
  await expect(ai).toContainText("Original value kept");

  const duplicate = issueItem(page, "Line 33");
  await tabTo(page, duplicate.getByRole("button", { name: "Remove row" }));
  await page.keyboard.press("Enter");
  await expect(duplicate).toContainText("Row removed");

  const flagged = issueItem(page, "Line 29, bedrooms");
  await tabTo(page, flagged.getByRole("button", { name: "Skip for now" }));
  await page.keyboard.press("Enter");
  await expect(flagged).not.toHaveClass(/bg-selected/);
  await tabTo(page, flagged.getByRole("button", { name: "It is correct" }));
  await page.keyboard.press(" ");
  await expect(flagged).toContainText("Marked as correct");

  const edited = issueItem(page, "Line 36, list_price");
  await tabTo(page, edited.getByRole("button", { name: "Edit value" }));
  await page.keyboard.press("Enter");
  await expect(edited.getByRole("textbox")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(edited.getByRole("textbox")).toHaveCount(0);
  await tabTo(page, edited.getByRole("button", { name: "Edit value" }));
  await page.keyboard.press("Enter");
  await page.keyboard.type("1283000");
  await page.keyboard.press("Enter");
  await expect(edited).toContainText("Changed to 1283000");

  const undo = page.getByRole("button", { name: "Undo", exact: true });
  await tabTo(page, undo);
  await page.keyboard.press("Enter");
  await expect(edited).not.toContainText("Changed to");
  await expectAccessible(page);
});
