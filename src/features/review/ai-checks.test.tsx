import {
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";

import { apiErrorBody } from "@/lib/api-error";
import { fakeFetch } from "@/features/testing/fake-services";
import { openedFile } from "@/features/testing/review-fixture";

import { AiChecks } from "./ai-checks";
import { type ReviewEvent } from "./review-state";
import { useAiChecks } from "./use-ai-checks";

describe("AiChecks", () => {
  it("lists each check running, done or failed, with Try again on a failure", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const { container } = render(
      <AiChecks
        checks={{
          consistency: { status: "done", found: 2 },
          duplicates: { status: "done", found: 0 },
          derivations: { status: "running" },
          validations: { status: "failed", message: "Try again later." },
        }}
        onRetry={onRetry}
      />,
    );

    expect(screen.getByText("AI checks, 2 of 4 done")).toBeInTheDocument();
    const checks = screen.getByRole("list", { name: "AI checks" });
    expect(
      within(checks)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "Variants2 found",
      "Near duplicatesNone found",
      "Missing valuesChecking",
      "Impossible valuesTry again later.Try again",
    ]);
    await user.click(
      screen.getByRole("button", {
        name: "Try again: Impossible values check",
      }),
    );
    expect(onRetry).toHaveBeenCalledWith("validations");
    expect(await axe.run(container)).toHaveNoViolations();
  });

  it("sums up when every check is done", () => {
    render(
      <AiChecks
        checks={{
          consistency: { status: "done", found: 2 },
          duplicates: { status: "done", found: 0 },
          derivations: { status: "done", found: 1 },
          validations: { status: "done", found: 0 },
        }}
        onRetry={vi.fn()}
      />,
    );

    expect(
      screen.getByText("AI checks done. They added 3 issues."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });
});

describe("useAiChecks", () => {
  const input = {
    dataset: openedFile.dataset,
    profiles: openedFile.profiles,
    ruleIssues: openedFile.ruleIssues,
    nearDuplicates: [],
    today: "2026-12-06",
  };

  it("runs every check once for a fresh review and reports how each ends", async () => {
    const dispatch = vi.fn<(event: ReviewEvent) => void>();
    const fetch = vi.fn(
      fakeFetch({
        validations: Response.json(apiErrorBody("timeout"), { status: 504 }),
      }),
    );
    renderHook(() => useAiChecks({ ...input, fetch }, dispatch, true));

    await waitFor(() => expect(dispatch).toHaveBeenCalledTimes(7));
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(dispatch).toHaveBeenCalledWith({
      type: "check-ended",
      task: "duplicates",
      state: { status: "done", found: 0 },
      issues: [],
    });
    expect(dispatch).toHaveBeenCalledWith({
      type: "check-ended",
      task: "validations",
      state: {
        status: "failed",
        message:
          "This step took too long. Try again, or analyze a smaller file.",
      },
      issues: [],
    });
  });

  it("runs nothing by itself for a restored review, and one check on Try again", async () => {
    const dispatch = vi.fn<(event: ReviewEvent) => void>();
    const fetch = vi.fn(fakeFetch());
    const { result } = renderHook(() =>
      useAiChecks({ ...input, fetch }, dispatch, false),
    );

    expect(fetch).not.toHaveBeenCalled();
    result.current.retry("derivations");
    expect(dispatch).toHaveBeenCalledWith({
      type: "check-running",
      task: "derivations",
      again: true,
    });
    await waitFor(() =>
      expect(dispatch).toHaveBeenCalledWith(
        expect.objectContaining({ type: "check-ended", task: "derivations" }),
      ),
    );
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("aborts the checks still running when the page is hidden, and reports nothing for them", async () => {
    const dispatch = vi.fn<(event: ReviewEvent) => void>();
    const signals: AbortSignal[] = [];
    const fetch: typeof globalThis.fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        if (init?.signal) signals.push(init.signal);
        init?.signal?.addEventListener("abort", () =>
          reject(new DOMException("Aborted", "AbortError")),
        );
      });
    renderHook(() => useAiChecks({ ...input, fetch }, dispatch, true));
    await waitFor(() => expect(signals).toHaveLength(3));

    window.dispatchEvent(new Event("pagehide"));
    expect(signals.every((signal) => signal.aborted)).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(
      dispatch.mock.calls.filter(([event]) => event.type === "check-ended"),
    ).toEqual([
      [
        {
          type: "check-ended",
          task: "duplicates",
          state: { status: "done", found: 0 },
          issues: [],
        },
      ],
    ]);
  });
});
