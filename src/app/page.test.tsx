import { render, screen } from "@testing-library/react";
import axe from "axe-core";
import { expect, test } from "vitest";

import Home from "./page";

test("renders the main landmark and the page heading", () => {
  render(<Home />);

  expect(screen.getByRole("main")).toBeInTheDocument();
  expect(
    screen.getByRole("heading", { level: 1, name: "CSV Cleanup Assistant" }),
  ).toBeInTheDocument();
});

test("has no accessibility violations", async () => {
  const { container } = render(<Home />);

  expect(await axe.run(container)).toHaveNoViolations();
});
