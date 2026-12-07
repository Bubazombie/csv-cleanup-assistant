import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";

import { csvFile } from "@/features/testing/fake-services";

import { SavedReviewCard } from "./saved-review-card";
import { StartScreen } from "./start-screen";

function renderStart(props: Partial<Parameters<typeof StartScreen>[0]> = {}) {
  const handlers = {
    onFile: vi.fn(),
    onSample: vi.fn(),
    onContinue: vi.fn(),
    onDiscard: vi.fn(),
  };
  const view = render(
    <StartScreen
      heading={createRef()}
      reading={null}
      error={null}
      saved={null}
      {...handlers}
      {...props}
    />,
  );
  return { ...view, ...handlers };
}

describe("StartScreen", () => {
  it("offers a file picker labelled by the whole drop zone, with the limits", async () => {
    const user = userEvent.setup();
    const { onFile, container } = renderStart();
    const input = screen.getByLabelText("Drop a CSV file here");

    expect(input).toHaveAttribute("type", "file");
    expect(input).toHaveAccessibleDescription(
      "CSV, up to 5 MB, 10,000 rows and 50 columns.",
    );
    await user.upload(input, csvFile("a\n1\n"));
    expect(onFile).toHaveBeenCalledWith(
      expect.objectContaining({ name: "data.csv" }),
    );
    expect(await axe.run(container)).toHaveNoViolations();
  });

  it("opens the sample on request", async () => {
    const user = userEvent.setup();
    const { onSample } = renderStart();

    await user.click(
      screen.getByRole("button", { name: "Open the sample file" }),
    );
    expect(onSample).toHaveBeenCalledOnce();
  });

  it("shows the reading state and ignores other files meanwhile", async () => {
    const user = userEvent.setup();
    const { onFile } = renderStart({ reading: "big.csv" });

    expect(screen.getByText("Reading big.csv")).toBeInTheDocument();
    await user.upload(
      screen.getByLabelText("Reading big.csv"),
      csvFile("a\n1\n"),
    );
    expect(onFile).not.toHaveBeenCalled();
  });

  it("links the error to the file input", async () => {
    const { container } = renderStart({ error: "a.txt is not a CSV file." });

    expect(
      screen.getByLabelText("Drop a CSV file here"),
    ).toHaveAccessibleDescription(
      "CSV, up to 5 MB, 10,000 rows and 50 columns. a.txt is not a CSV file.",
    );
    expect(await axe.run(container)).toHaveNoViolations();
  });

  it("shows when a file is dragged over and opens a dropped file", () => {
    const { onFile } = renderStart();
    const zone = screen.getByText("Drop a CSV file here").closest("label");
    if (zone === null) throw new Error("no drop zone");

    // jsdom has no DragEvent, so the pointer's next target is set on the event by hand.
    const leaveTo = (target: Element | null) => {
      const leave = createEvent.dragLeave(zone);
      Object.defineProperty(leave, "relatedTarget", { value: target });
      fireEvent(zone, leave);
    };
    fireEvent.dragEnter(zone);
    expect(screen.getByText("Drop the file to open it")).toBeInTheDocument();
    leaveTo(zone.firstElementChild);
    expect(screen.getByText("Drop the file to open it")).toBeInTheDocument();
    leaveTo(document.body);
    expect(screen.getByText("Drop a CSV file here")).toBeInTheDocument();

    const file = csvFile("a\n1\n");
    const drop = createEvent.drop(zone);
    Object.defineProperty(drop, "dataTransfer", { value: { files: [file] } });
    fireEvent.dragOver(zone);
    fireEvent(zone, drop);
    expect(onFile).toHaveBeenCalledWith(file);
    expect(screen.getByText("Drop a CSV file here")).toBeInTheDocument();
  });

  it("shows the saved review card only when there is one", () => {
    renderStart({
      saved: { fileName: "listings.csv", total: 10, resolved: 3 },
    });

    expect(
      screen.getByRole("region", { name: "Continue where you left off" }),
    ).toHaveTextContent(
      "listings.csv, 3 of 10 issues resolved. Saved in this browser.",
    );
  });
});

describe("SavedReviewCard", () => {
  function renderCard() {
    const onContinue = vi.fn();
    const onDiscard = vi.fn();
    const view = render(
      <SavedReviewCard
        summary={{ fileName: "listings.csv", total: 1, resolved: 0 }}
        onContinue={onContinue}
        onDiscard={onDiscard}
      />,
    );
    return { ...view, onContinue, onDiscard };
  }

  it("continues the saved review", async () => {
    const user = userEvent.setup();
    const { onContinue } = renderCard();

    await user.click(screen.getByRole("button", { name: "Continue review" }));
    expect(onContinue).toHaveBeenCalledOnce();
  });

  it("asks before discarding, with focus on Discard it, and can keep it", async () => {
    const user = userEvent.setup();
    const { onDiscard, container } = renderCard();

    await user.click(screen.getByRole("button", { name: "Discard" }));
    expect(
      screen.getByRole("heading", {
        name: "Discard your review of listings.csv?",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Your decisions on its 1 issue will be deleted from this browser. The file itself is not changed.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Discard it" })).toHaveFocus();
    expect(await axe.run(container)).toHaveNoViolations();

    await user.click(screen.getByRole("button", { name: "Keep it" }));
    expect(screen.getByRole("button", { name: "Discard" })).toHaveFocus();
    expect(onDiscard).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Discard" }));
    await user.click(screen.getByRole("button", { name: "Discard it" }));
    expect(onDiscard).toHaveBeenCalledOnce();
  });
});
