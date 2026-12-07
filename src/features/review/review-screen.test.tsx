import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";

import { type AnalysisTask } from "@/core/analysis/tasks";
import { type Issue } from "@/core/model/issue";
import { apiErrorBody } from "@/lib/api-error";
import { type Services } from "@/features/galley/services";
import {
  fakeFetch,
  fakeServices,
  memoryStore,
  usage,
} from "@/features/testing/fake-services";
import { openedFile, ruleIssues } from "@/features/testing/review-fixture";

import { ReviewScreen } from "./review-screen";
import { freshReview, toSession, type ReviewOrigin } from "./review-state";

/** The consistency check finds ACT on line 5, which a rule also fixes another way. */
const AI_FINDINGS = {
  consistency: {
    groups: [
      {
        column: "status",
        canonical: "Active",
        variants: ["ACT"],
        rationale: "ACT is short for Active.",
        confidence: 0.9,
      },
    ],
  },
};

function renderReview(
  options: { origin?: ReviewOrigin; services?: Partial<Services> } = {},
) {
  const announce = vi.fn();
  const showToast = vi.fn();
  const onStartOver = vi.fn();
  const onNotSaving = vi.fn();
  const services = fakeServices({
    fetch: fakeFetch(AI_FINDINGS),
    ...options.services,
  });
  const view = render(
    <ReviewScreen
      origin={options.origin ?? { kind: "fresh", file: openedFile }}
      services={services}
      heading={createRef()}
      announce={announce}
      showToast={showToast}
      onNotSaving={onNotSaving}
      onStartOver={onStartOver}
    />,
  );
  return {
    ...view,
    announce,
    showToast,
    onStartOver,
    onNotSaving,
    services,
    user: userEvent.setup(),
  };
}

const panel = () => screen.getByRole("complementary", { name: "Review" });
const list = () => within(panel()).getAllByRole("list").at(-1) as HTMLElement;
const item = (title: string) => {
  const button = within(list()).getByRole("button", { name: title });
  const element = button.closest("li");
  if (element === null) throw new Error(`no item for ${title}`);
  return element;
};
const inItem = (title: string) => within(item(title));
/** Line 5, status has two items: the rule's suggestion, then the AI's. */
const statusItems = () => {
  const [rule, ai] = within(list())
    .getAllByRole("button", { name: "Line 5, status" })
    .map((title) => title.closest("li"));
  if (!rule || !ai) throw new Error("expected two items for Line 5, status");
  return { rule, ai };
};
const checksDone = () =>
  screen.findByText("AI checks done. They added 1 issue.");

/** A fetch whose answers wait until the test releases them. */
function heldFetch() {
  const pending = new Map<AnalysisTask, (response: Response) => void>();
  const fetch: typeof globalThis.fetch = (url, init) =>
    new Promise((resolve, reject) => {
      const task = String(url).split("/").pop() as AnalysisTask;
      pending.set(task, resolve);
      init?.signal?.addEventListener("abort", () =>
        reject(new DOMException("Aborted", "AbortError")),
      );
    });
  const answer = async (task: AnalysisTask, response: Response) => {
    await waitFor(() => expect(pending.has(task)).toBe(true));
    await act(async () => pending.get(task)?.(response));
  };
  return { fetch, answer };
}

describe("ReviewScreen", () => {
  it("shows the file, the marked rows and the issues, with no accessibility violations", async () => {
    const { container } = renderReview();
    await checksDone();

    expect(screen.getByText("homes.csv")).toBeInTheDocument();
    expect(screen.getByText("10 rows, 4 columns")).toBeInTheDocument();
    expect(screen.getByText("4 of 10")).toBeInTheDocument();
    const table = screen.getByRole("table", {
      name: "Rows of homes.csv that have issues, with suggested changes marked",
    });
    expect(table).toHaveAttribute("aria-rowcount", "5");
    expect(
      within(table).getByRole("button", {
        name: /^Line 2, status: change suggested by a rule\.\s*Active\s*active, new value then old\. Show details\.$/,
      }),
    ).toBeInTheDocument();
    expect(
      within(table).getByRole("button", {
        name: /^Line 3, price: needs review\.\s*empty\. Show details\.$/,
      }),
    ).toHaveTextContent("empty");
    expect(
      within(table).getByRole("button", {
        name: /^Line 5, status: change suggested by a rule, and 1 more issue\./,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("progressbar", { name: "Issues resolved" }),
    ).toHaveAttribute("aria-valuemax", "8");
    expect(within(panel()).getByText("of 8 resolved")).toBeInTheDocument();
    expect(await axe.run(container)).toHaveNoViolations();
  });

  it("names the source of every change in its badge and kind", async () => {
    renderReview();
    await checksDone();

    expect(item("Line 2, status")).toHaveTextContent("RuleInconsistent");
    const ai = within(list())
      .getAllByRole("listitem")
      .find((element) => element.textContent?.includes("AI"));
    expect(ai).toHaveTextContent("ACT is short for Active.");
  });

  it("shows each AI check running, then done with its count, then a summary", async () => {
    const { fetch, answer } = heldFetch();
    const { announce } = renderReview({ services: { fetch } });

    const checks = screen.getByRole("list", { name: "AI checks" });
    expect(screen.getByText("AI checks, 1 of 4 done")).toBeInTheDocument();
    expect(within(checks).getAllByText("Checking")).toHaveLength(3);

    await answer(
      "consistency",
      Response.json({
        task: "consistency",
        findings: AI_FINDINGS.consistency,
        usage,
      }),
    );
    expect(await within(checks).findByText("1 found")).toBeInTheDocument();
    expect(announce).toHaveBeenCalledWith(
      "Variants check done: 1 issue added.",
    );
    expect(screen.getByText("AI checks, 2 of 4 done")).toBeInTheDocument();

    await answer(
      "validations",
      Response.json({ task: "validations", findings: { rules: [] }, usage }),
    );
    await answer(
      "derivations",
      Response.json({
        task: "derivations",
        findings: { derivations: [] },
        usage,
      }),
    );
    expect(await checksDone()).toBeInTheDocument();
    expect(announce).toHaveBeenCalledWith(
      "Missing values check done: nothing found.",
    );
  });

  it("shows a failed check with the service's message and tries it again", async () => {
    let fail = true;
    const answers = fakeFetch(AI_FINDINGS);
    const fetch: typeof globalThis.fetch = (url, init) =>
      String(url).endsWith("validations") && fail
        ? Promise.resolve(
            Response.json(apiErrorBody("rate-limited"), { status: 429 }),
          )
        : answers(url, init);
    const { user, announce } = renderReview({ services: { fetch } });

    const message =
      "The analysis service is busy right now. Wait a minute and try again.";
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(announce).toHaveBeenCalledWith(
      `Impossible values check could not finish. ${message}`,
    );
    fail = false;
    await user.click(
      screen.getByRole("button", {
        name: "Try again: Impossible values check",
      }),
    );
    expect(announce).toHaveBeenCalledWith(
      "Impossible values check running again.",
    );
    expect(await checksDone()).toBeInTheDocument();
  });

  it("explains a check turned away by the edge rate limit, with Try again", async () => {
    const answers = fakeFetch(AI_FINDINGS);
    const fetch: typeof globalThis.fetch = (url, init) =>
      String(url).endsWith("validations")
        ? Promise.resolve(
            new Response("<html><body>Too Many Requests</body></html>", {
              status: 429,
              headers: { "content-type": "text/html" },
            }),
          )
        : answers(url, init);
    const { announce } = renderReview({ services: { fetch } });

    const message =
      "Too many checks were run from your network in the last few minutes. Wait a few minutes, then try again.";
    const checks = await screen.findByRole("list", { name: "AI checks" });
    const failed = (await within(checks).findByText(message)).closest("li");
    if (failed === null) throw new Error("no item for the failed check");
    expect(failed).toHaveTextContent("Impossible values");
    expect(
      within(failed).getByRole("button", {
        name: "Try again: Impossible values check",
      }),
    ).toBeInTheDocument();
    expect(announce).toHaveBeenCalledWith(
      `Impossible values check could not finish. ${message}`,
    );
    expect(
      announce.mock.calls.filter(([text]) => String(text).includes(message)),
    ).toHaveLength(1);
  });

  it("accepts a change, moves to the next issue and announces it", async () => {
    const { user, announce } = renderReview();
    await checksDone();

    await user.click(
      inItem("Line 2, status").getByRole("button", { name: "Accept" }),
    );

    expect(
      inItem("Line 2, status").getByText("Change accepted"),
    ).toBeInTheDocument();
    expect(announce).toHaveBeenCalledWith("Line 2, status: change accepted.");
    await waitFor(() =>
      expect(
        within(list()).getByRole("button", { name: "Line 2, price" }),
      ).toHaveFocus(),
    );
    expect(panel()).toHaveTextContent("1 of 8 resolved");
    const table = screen.getByRole("table");
    expect(within(table).getByText("Active")).toHaveClass(
      "shadow-accepted-rule",
    );
  });

  it("keeps the original, removes or keeps duplicate rows, and marks flags as correct", async () => {
    const { user } = renderReview();
    await checksDone();

    await user.click(
      inItem("Line 2, price").getByRole("button", { name: "Keep original" }),
    );
    expect(
      inItem("Line 2, price").getByText("Original value kept"),
    ).toBeInTheDocument();

    expect(item("Line 4")).toHaveTextContent(
      "Remove line 4, which repeats line 2.",
    );
    await user.click(
      inItem("Line 4").getByRole("button", { name: "Keep both" }),
    );
    expect(inItem("Line 4").getByText("Both rows kept")).toBeInTheDocument();
    await user.click(
      inItem("Line 4").getByRole("button", {
        name: "Undo the decision on Line 4",
      }),
    );
    await user.click(
      inItem("Line 4").getByRole("button", { name: "Remove row" }),
    );
    expect(inItem("Line 4").getByText("Row removed")).toBeInTheDocument();
    expect(
      screen.getByRole("rowheader", { name: "4" }).closest("tr"),
    ).toHaveClass("bg-removed");

    await user.click(
      inItem("Line 3, price").getByRole("button", { name: "It is correct" }),
    );
    expect(
      inItem("Line 3, price").getByText("Marked as correct"),
    ).toBeInTheDocument();
  });

  it("skips a flag without deciding it", async () => {
    const { user } = renderReview();
    await checksDone();

    await user.click(
      inItem("Line 3, price").getByRole("button", { name: "Skip for now" }),
    );

    expect(
      inItem("Line 3, price").getByRole("button", { name: "It is correct" }),
    ).toBeInTheDocument();
    expect(item("Line 4")).toHaveClass("bg-selected");
  });

  it("choosing one of two values for a cell answers the other", async () => {
    const { user } = renderReview();
    await checksDone();

    await user.click(
      within(statusItems().ai).getByRole("button", { name: "Accept" }),
    );

    expect(
      within(statusItems().ai).getByText("Change accepted"),
    ).toBeInTheDocument();
    expect(
      within(statusItems().rule).getByText("Another value was chosen"),
    ).toBeInTheDocument();
  });

  it("edits a value: the field is focused and selected, Enter saves", async () => {
    const { user, announce } = renderReview();
    await checksDone();

    await user.click(
      inItem("Line 2, price").getByRole("button", { name: "Edit value" }),
    );
    const field = screen.getByRole("textbox", { name: "New value for price" });
    expect(field).toHaveFocus();
    expect(field).toHaveValue("450000");
    expect(
      [field as HTMLInputElement].map((f) => [
        f.selectionStart,
        f.selectionEnd,
      ]),
    ).toEqual([[0, 6]]);

    await user.keyboard("455000{Enter}");
    expect(
      inItem("Line 2, price").getByText("Changed to 455000"),
    ).toBeInTheDocument();
    expect(announce).toHaveBeenCalledWith("Line 2, price: changed to 455000.");
    const edited = within(screen.getByRole("table")).getByText("455000");
    expect(edited.className).toMatch(/decoration-dashed/);
  });

  it("cancels an edit with Esc or Cancel and returns focus to the issue", async () => {
    const { user } = renderReview();
    await checksDone();

    await user.click(
      inItem("Line 3, price").getByRole("button", { name: "Edit value" }),
    );
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(
        within(list()).getByRole("button", { name: "Line 3, price" }),
      ).toHaveFocus(),
    );

    await user.click(
      inItem("Line 3, price").getByRole("button", { name: "Edit value" }),
    );
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("undoes the last decision from the header", async () => {
    const { user, announce } = renderReview();
    await checksDone();
    const undo = screen.getByRole("button", { name: "Undo" });

    expect(undo).toBeDisabled();
    await user.click(
      inItem("Line 2, status").getByRole("button", { name: "Accept" }),
    );
    expect(undo).toBeEnabled();
    await user.click(undo);

    expect(
      inItem("Line 2, status").getByRole("button", { name: "Accept" }),
    ).toBeInTheDocument();
    expect(announce).toHaveBeenCalledWith("Line 2, status: decision undone.");
    expect(undo).toBeDisabled();
  });

  it("filters the list by kind and accepts every suggested change shown", async () => {
    const { user, announce } = renderReview();
    await checksDone();
    const filters = screen.getByRole("group", {
      name: "Show issues of one kind",
    });

    expect(
      within(filters).getByRole("button", { name: /^All\s*8$/ }),
    ).toHaveAttribute("aria-pressed", "true");
    await user.click(
      within(filters).getByRole("button", { name: /^Inconsistent\s*3$/ }),
    );
    expect(within(list()).getAllByRole("listitem")).toHaveLength(3);
    expect(
      screen.queryByRole("button", { name: /Accept all/ }),
    ).not.toBeInTheDocument();

    await user.click(
      within(filters).getByRole("button", { name: /^All\s*8$/ }),
    );
    await user.click(
      screen.getByRole("button", {
        name: "Accept all 3 suggested changes shown",
      }),
    );
    expect(announce).toHaveBeenCalledWith("3 changes accepted.");
    expect(
      screen.queryByRole("button", { name: /Accept all/ }),
    ).not.toBeInTheDocument();
  });

  it("opens the first open issue of a column from its header button, with a tooltip", async () => {
    const { user } = renderReview();
    await checksDone();
    const button = screen.getByRole("button", {
      name: "Show the 3 open issues in price",
    });

    await user.hover(button);
    expect(
      within(button).getByText(
        "3 issues in this column still need a decision. Click to see the first one.",
      ),
    ).toHaveAttribute("data-visible", "true");
    await user.click(
      inItem("Line 2, status").getByRole("button", { name: "Accept" }),
    );
    await user.click(button);
    expect(item("Line 2, price")).toHaveClass("bg-selected");
  });

  it("selects an issue from its mark in the table", async () => {
    const { user } = renderReview();
    await checksDone();

    await user.click(
      screen.getByRole("button", {
        name: /^Line 3, price: needs review\.\s*empty\. Show details\.$/,
      }),
    );

    expect(item("Line 3, price")).toHaveClass("bg-selected");
  });

  it("shows the completion block once every issue and check is done, and exports", async () => {
    const download = vi.fn();
    const { user, showToast } = renderReview({ services: { download } });
    await checksDone();

    await user.click(
      screen.getByRole("button", {
        name: "Accept all 3 suggested changes shown",
      }),
    );
    for (const title of ["Line 3, price", "Line 5", "Line 5, price"]) {
      await user.click(
        inItem(title).getByRole("button", { name: "It is correct" }),
      );
    }
    await user.click(
      within(statusItems().ai).getByRole("button", { name: "Keep original" }),
    );
    await user.click(
      within(statusItems().rule).getByRole("button", { name: "Accept" }),
    );

    expect(screen.getByText("Every issue is resolved")).toBeInTheDocument();
    await user.click(
      within(panel()).getByRole("button", { name: /^Export clean file/ }),
    );
    expect(download).toHaveBeenCalledWith(
      "homes-clean.csv",
      expect.stringContaining("12 Oak St,Active,450000,"),
    );
    expect(download).toHaveBeenCalledWith(
      "homes-changes.csv",
      expect.stringContaining("row,column,before,after"),
    );
    expect(showToast).toHaveBeenCalledWith(
      "Downloaded homes-clean.csv and homes-changes.csv.",
    );
  });

  it("says how many open issues kept their values in an export from the header", async () => {
    const { user, showToast } = renderReview();
    await checksDone();

    await user.click(
      screen.getByRole("button", { name: /^Export clean file/ }),
    );

    expect(showToast).toHaveBeenCalledWith(
      "Downloaded homes-clean.csv and homes-changes.csv. 8 open issues kept their original values.",
    );
  });

  it("asks before starting over, in a modal dialog", async () => {
    const { user, onStartOver } = renderReview();
    await checksDone();

    await user.click(screen.getByRole("button", { name: "Start over" }));
    const dialog = screen.getByRole("dialog", { name: "Start over?" });
    expect(dialog).toHaveAccessibleDescription(
      "Your review of homes.csv will be cleared from this browser. The file itself is not changed.",
    );
    expect(
      within(dialog).getByRole("button", { name: "Keep reviewing" }),
    ).toHaveFocus();
    await user.click(
      within(dialog).getByRole("button", { name: "Keep reviewing" }),
    );
    expect(dialog).not.toHaveAttribute("open");
    expect(onStartOver).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Start over" }));
    await user.click(
      within(dialog).getByRole("button", { name: "Start over" }),
    );
    expect(onStartOver).toHaveBeenCalledOnce();
  });

  it("switches between the issues and the table on a phone, and back on selecting a mark", async () => {
    const { user } = renderReview();
    await checksDone();
    const view = screen.getByRole("group", { name: "View" });
    const issues = within(view).getByRole("button", {
      name: /^Issues\s*8 open$/,
    });
    const table = within(view).getByRole("button", { name: "Table" });

    expect(issues).toHaveAttribute("aria-pressed", "true");
    expect(panel()).toHaveClass("flex");
    await user.click(table);
    expect(table).toHaveAttribute("aria-pressed", "true");
    expect(panel()).toHaveClass("hidden");
    expect(screen.getByRole("region", { name: "Data" })).toHaveClass("flex");

    await user.click(
      screen.getByRole("button", {
        name: /^Line 3, price: needs review\.\s*empty\. Show details\.$/,
      }),
    );
    expect(issues).toHaveAttribute("aria-pressed", "true");
  });

  it("saves the review after each change and restores it without calling the model", async () => {
    const store = memoryStore();
    const { user, unmount } = renderReview({
      services: { sessionStore: store },
    });
    await checksDone();
    await user.click(
      inItem("Line 2, status").getByRole("button", { name: "Accept" }),
    );
    await waitFor(() =>
      expect(store.current()?.history).toEqual([["variant:r0.c1"]]),
    );
    unmount();

    const fetch = vi.fn(fakeFetch());
    const saved = store.current();
    if (saved === null) throw new Error("nothing was saved");
    renderReview({
      origin: { kind: "restored", session: saved },
      services: { fetch },
    });

    expect(await checksDone()).toBeInTheDocument();
    expect(
      inItem("Line 2, status").getByText("Change accepted"),
    ).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("restores a check that never finished as failed, with Try again", async () => {
    const session = toSession(freshReview(openedFile));
    const fetch = vi.fn(fakeFetch());
    const { user } = renderReview({
      origin: { kind: "restored", session },
      services: { fetch },
    });

    expect(
      screen.getAllByText(
        "This check stopped when the page was closed. Try again.",
      ),
    ).toHaveLength(4);
    expect(fetch).not.toHaveBeenCalled();
    await user.click(
      screen.getByRole("button", { name: "Try again: Variants check" }),
    );
    expect(await screen.findByText("None found")).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("reports once that it cannot save", async () => {
    const store = memoryStore();
    store.save = () => Promise.resolve({ ok: false, error: "unavailable" });
    const { onNotSaving } = renderReview({ services: { sessionStore: store } });

    await waitFor(() => expect(onNotSaving).toHaveBeenCalled());
  });

  it("aborts the running checks when the review closes", async () => {
    const signals: AbortSignal[] = [];
    const fetch: typeof globalThis.fetch = (_url, init) => {
      if (init?.signal) signals.push(init.signal);
      return new Promise(() => undefined);
    };
    const { unmount } = renderReview({ services: { fetch } });
    await waitFor(() => expect(signals.length).toBeGreaterThan(0));

    unmount();
    expect(signals.every((signal) => signal.aborted)).toBe(true);
  });

  it("renders a long list a page at a time", async () => {
    const many: Issue[] = Array.from({ length: 120 }, (_, index) => ({
      ...ruleIssues[2],
      id: `missing-value:r${index % 5}.c3#${index}`,
      cells: [{ rowId: `r${index % 5}` as const, columnId: "c3" as const }],
      rowIds: [`r${index % 5}` as const],
    })) as Issue[];
    const { user } = renderReview({
      origin: { kind: "fresh", file: { ...openedFile, ruleIssues: many } },
      services: { fetch: fakeFetch() },
    });
    await screen.findByText("AI checks done. They added no issues.");

    expect(
      within(list()).getAllByRole("button", { name: /^Line \d, notes$/ }),
    ).toHaveLength(50);
    await user.click(screen.getByRole("button", { name: "Show more issues" }));
    expect(
      within(list()).getAllByRole("button", { name: /^Line \d, notes$/ }),
    ).toHaveLength(100);
    await user.click(screen.getByRole("button", { name: "Show more issues" }));
    expect(
      screen.queryByRole("button", { name: "Show more issues" }),
    ).not.toBeInTheDocument();
  });
});
