import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";

import { err } from "@/lib/result";
import { freshReview, toSession } from "@/features/review/review-state";
import {
  csvFile,
  fakeServices,
  memoryStore,
} from "@/features/testing/fake-services";
import { openedFile } from "@/features/testing/review-fixture";

import { GalleyApp, NOT_SAVING_MESSAGE } from "./galley-app";
import { type Services } from "./services";

/** Finds visible text, leaving out the copy in the live region. */
async function onScreen(text: string) {
  const found = await screen.findAllByText(text);
  const visible = found.filter(
    (element) => element.closest("[aria-live]") === null,
  );
  if (visible.length !== 1)
    throw new Error(`${visible.length} copies of ${text}`);
  return visible[0];
}

function renderApp(overrides: Partial<Services> = {}) {
  const services = fakeServices(overrides);
  const view = render(<GalleyApp services={services} />);
  const liveRegion = () => {
    const region = view.container.querySelector("[aria-live=polite]");
    if (region === null) throw new Error("no live region");
    return region;
  };
  return { ...view, services, liveRegion, user: userEvent.setup() };
}

describe("GalleyApp", () => {
  it("starts on the start screen with no accessibility violations", async () => {
    const { container } = renderApp();

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Proofread a CSV before anyone relies on it.",
      }),
    ).toBeInTheDocument();
    expect(await axe.run(container)).toHaveNoViolations();
  });

  it("explains a file it cannot open, and announces it", async () => {
    const { liveRegion } = renderApp();
    // The picker filters by type; a drop or another browser may still send other files.
    const user = userEvent.setup({ applyAccept: false });

    await user.upload(
      screen.getByLabelText("Drop a CSV file here"),
      new File(["x"], "notes.txt", { type: "text/plain" }),
    );

    const message =
      "notes.txt is not a CSV file. Save it as CSV from your spreadsheet app, then try again.";
    expect(await onScreen(message)).toBeInTheDocument();
    expect(liveRegion()).toHaveTextContent(message);
  });

  it("opens the sample, previews it, checks it and starts over", async () => {
    const store = memoryStore();
    const { user, liveRegion } = renderApp({ sessionStore: store });

    await user.click(
      screen.getByRole("button", { name: "Open the sample file" }),
    );
    const heading = await screen.findByRole("heading", {
      level: 1,
      name: "listings.csv",
    });
    expect(heading).toHaveFocus();
    expect(liveRegion()).toHaveTextContent(
      "listings.csv is open. 80 rows, 17 columns.",
    );

    await user.click(screen.getByRole("button", { name: "Check this file" }));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Review" }),
    ).toHaveFocus();
    await waitFor(() => expect(store.current()).not.toBeNull());

    await user.click(screen.getByRole("button", { name: "Start over" }));
    const dialog = screen.getByRole("dialog", { name: "Start over?" });
    await user.click(
      within(dialog).getByRole("button", { name: "Start over" }),
    );
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Proofread a CSV before anyone relies on it.",
      }),
    ).toHaveFocus();
    await waitFor(() => expect(store.current()).toBeNull());
  });

  it("goes back from the preview to choose another file", async () => {
    const { user } = renderApp();

    await user.upload(
      screen.getByLabelText("Drop a CSV file here"),
      csvFile("city\nDenver\n", "homes.csv"),
    );
    await user.click(
      await screen.findByRole("button", { name: "Choose another file" }),
    );

    expect(screen.getByLabelText("Drop a CSV file here")).toBeInTheDocument();
  });

  it("says when the sample cannot be loaded", async () => {
    const { user } = renderApp({
      loadSample: () => Promise.reject(new Error("offline")),
    });

    await user.click(
      screen.getByRole("button", { name: "Open the sample file" }),
    );

    expect(
      await onScreen(
        "listings.csv could not be read. Try saving it again as CSV.",
      ),
    ).toBeInTheDocument();
  });

  it("offers a saved review and continues it", async () => {
    const session = toSession(freshReview(openedFile));
    const { user } = renderApp({ sessionStore: memoryStore(session) });

    const card = await screen.findByRole("region", {
      name: "Continue where you left off",
    });
    expect(card).toHaveTextContent(
      "homes.csv, 0 of 7 issues resolved. Saved in this browser.",
    );
    await user.click(
      within(card).getByRole("button", { name: "Continue review" }),
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: "Review" }),
    ).toBeInTheDocument();
    expect(screen.getByText("homes.csv")).toBeInTheDocument();
  });

  it("discards a saved review after confirmation", async () => {
    const store = memoryStore(toSession(freshReview(openedFile)));
    const { user, liveRegion } = renderApp({ sessionStore: store });

    await user.click(await screen.findByRole("button", { name: "Discard" }));
    await user.click(screen.getByRole("button", { name: "Discard it" }));

    await waitFor(() =>
      expect(
        screen.queryByRole("region", { name: /Discard/ }),
      ).not.toBeInTheDocument(),
    );
    expect(store.current()).toBeNull();
    expect(liveRegion()).toHaveTextContent("The saved review was discarded.");
  });

  it("says once that this browser cannot save, without blocking anything", async () => {
    const store = memoryStore();
    store.load = () => Promise.resolve(err("unavailable"));
    store.clear = () => Promise.resolve(err("unavailable"));
    const { user } = renderApp({ sessionStore: store });

    expect(await onScreen(NOT_SAVING_MESSAGE)).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Open the sample file" }),
    );
    await user.click(
      await screen.findByRole("button", { name: "Check this file" }),
    );
    await user.click(screen.getByRole("button", { name: "Start over" }));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Start over",
      }),
    );
    expect(
      screen
        .getAllByText(NOT_SAVING_MESSAGE)
        .filter((element) => element.closest("[aria-live]") === null),
    ).toHaveLength(1);
  });

  it("ignores a second file while one is being read", async () => {
    const prepare = vi.fn<Services["prepareFile"]>(
      () => new Promise(() => undefined),
    );
    const { user } = renderApp({ prepareFile: prepare });
    const input = screen.getByLabelText("Drop a CSV file here");

    await user.upload(input, csvFile("a\n1\n"));
    await user.upload(
      screen.getByLabelText("Reading data.csv"),
      csvFile("b\n2\n"),
    );

    expect(prepare).toHaveBeenCalledOnce();
  });
});
