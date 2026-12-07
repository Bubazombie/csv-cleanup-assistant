import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { useRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { AppBar } from "./app-bar";
import { Button } from "./button";
import { ChangeMarkLines } from "./change-mark";
import { Dialog } from "./dialog";
import { Toast } from "./toast";
import { TooltipButton } from "./tooltip";

describe("Button", () => {
  it("is a plain button unless told otherwise, with its variant's look", () => {
    render(
      <form onSubmit={(event) => event.preventDefault()}>
        <Button variant="dark">Accept</Button>
        <Button variant="link" type="submit">
          Save
        </Button>
      </form>,
    );

    expect(screen.getByRole("button", { name: "Accept" })).toHaveAttribute(
      "type",
      "button",
    );
    expect(screen.getByRole("button", { name: "Accept" }).className).toMatch(
      /bg-ink/,
    );
    expect(screen.getByRole("button", { name: "Save" })).toHaveAttribute(
      "type",
      "submit",
    );
  });
});

describe("ChangeMarkLines", () => {
  it("writes the new value over the old one struck through, and an empty value in words", () => {
    const { container } = render(
      <p>
        <ChangeMarkLines after="357" before="" tone="ai" size="cell" />
      </p>,
    );

    expect(screen.getByText("357")).toHaveClass("text-ai");
    expect(container.querySelector("s")).toHaveTextContent("empty");
    expect(container.querySelector("s")).toHaveClass("italic");
  });
});

describe("AppBar", () => {
  it("shows the wordmark and what a step adds", () => {
    render(
      <AppBar taglineOnNarrow={false}>
        <span>extra</span>
      </AppBar>,
    );

    expect(screen.getByRole("banner")).toHaveTextContent(
      "GalleyCSV proofreadingextra",
    );
  });
});

describe("TooltipButton", () => {
  function renderTip(onClick = vi.fn()) {
    render(
      <TooltipButton
        label="Show the 2 open issues in price"
        tip="2 issues in this column still need a decision."
        align="end"
        onClick={onClick}
      >
        2 open
      </TooltipButton>,
    );
    const button = screen.getByRole("button", {
      name: "Show the 2 open issues in price",
    });
    const tip = screen.getByText(/still need a decision/);
    return { button, tip, onClick };
  }

  it("shows on hover, stays while hovered and hides when the pointer leaves", async () => {
    const user = userEvent.setup();
    const { button, tip } = renderTip();

    expect(tip).toHaveAttribute("data-visible", "false");
    await user.hover(button);
    expect(tip).toHaveAttribute("data-visible", "true");
    await user.hover(tip);
    expect(tip).toHaveAttribute("data-visible", "true");
    await user.unhover(button);
    expect(tip).toHaveAttribute("data-visible", "false");
  });

  it("shows on keyboard focus and hides with Esc until it is focused again", async () => {
    const user = userEvent.setup();
    const { button, tip } = renderTip();

    await user.tab();
    expect(button).toHaveFocus();
    expect(tip).toHaveAttribute("data-visible", "true");
    await user.keyboard("{Escape}");
    expect(tip).toHaveAttribute("data-visible", "false");
    await user.tab({ shift: true });
    await user.tab();
    expect(tip).toHaveAttribute("data-visible", "true");
  });

  it("does not show on a focus that is not from the keyboard", () => {
    const { button, tip } = renderTip();

    fireEvent.focus(button);
    expect(tip).toHaveAttribute("data-visible", "false");
  });

  it("hides the tooltip from assistive technology and acts on click", async () => {
    const user = userEvent.setup();
    const { button, tip, onClick } = renderTip();

    expect(tip).toHaveAttribute("aria-hidden", "true");
    await user.click(button);
    expect(onClick).toHaveBeenCalledOnce();
    expect(await axe.run(document.body)).toHaveNoViolations();
  });
});

describe("TooltipButton placement", () => {
  function renderInBounds(buttonLeft: number) {
    render(
      <div data-tooltip-bounds>
        <TooltipButton label="Show" tip="Tip" align="center" onClick={vi.fn()}>
          1 open
        </TooltipButton>
      </div>,
    );
    const bounds = document.querySelector("[data-tooltip-bounds]");
    const button = screen.getByRole("button", { name: "Show" });
    const rect = (left: number, width: number) =>
      ({ left, right: left + width, width }) as DOMRect;
    vi.spyOn(bounds as Element, "getBoundingClientRect").mockReturnValue(
      rect(0, 600),
    );
    vi.spyOn(button, "getBoundingClientRect").mockReturnValue(
      rect(buttonLeft, 40),
    );
    return { button, tip: screen.getByText("Tip") };
  }

  it("stays centred with room on both sides", async () => {
    const { button, tip } = renderInBounds(280);
    await userEvent.setup().hover(button);
    expect(tip).toHaveClass("left-1/2");
  });

  it("moves inside the right or left edge of its bounds", async () => {
    const user = userEvent.setup();
    const near = renderInBounds(540);
    await user.hover(near.button);
    expect(near.tip).toHaveClass("right-0");
  });

  it("moves inside the left edge", async () => {
    const { button, tip } = renderInBounds(10);
    await userEvent.setup().hover(button);
    expect(tip).toHaveClass("left-0");
  });
});

describe("Toast", () => {
  it("goes away by itself after a few seconds", () => {
    vi.useFakeTimers();
    const onDone = vi.fn();
    render(<Toast message="Downloaded." onDone={onDone} />);

    expect(screen.getByText("Downloaded.")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(4400));
    expect(onDone).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(200));
    expect(onDone).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });
});

describe("Dialog", () => {
  function Harness() {
    const [open, setOpen] = useState(false);
    const opener = useRef<HTMLButtonElement>(null);
    const keep = useRef<HTMLButtonElement>(null);
    return (
      <>
        <button ref={opener} type="button" onClick={() => setOpen(true)}>
          Open
        </button>
        <Dialog
          open={open}
          onClose={() => setOpen(false)}
          title="Start over?"
          description="Your review will be cleared."
          initialFocus={keep}
          returnFocus={opener}
        >
          <button ref={keep} type="button" onClick={() => setOpen(false)}>
            Keep reviewing
          </button>
        </Dialog>
      </>
    );
  }

  it("opens as a labelled modal with focus on the chosen button, and returns focus", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole("button", { name: "Open" }));
    const dialog = screen.getByRole("dialog", { name: "Start over?" });
    expect(dialog).toHaveAccessibleDescription("Your review will be cleared.");
    expect(
      screen.getByRole("button", { name: "Keep reviewing" }),
    ).toHaveFocus();
    expect(await axe.run(dialog)).toHaveNoViolations();

    await user.click(screen.getByRole("button", { name: "Keep reviewing" }));
    expect(dialog).not.toHaveAttribute("open");
    expect(screen.getByRole("button", { name: "Open" })).toHaveFocus();
  });

  it("closes on Esc through the native cancel event", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole("button", { name: "Open" }));
    const dialog = screen.getByRole("dialog");
    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    expect(dialog).not.toHaveAttribute("open");
  });
});
