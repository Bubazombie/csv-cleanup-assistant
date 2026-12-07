import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";

import { prepareFile } from "@/features/upload/prepare-file";

import { PreviewScreen } from "./preview-screen";

function opened(text: string) {
  const result = prepareFile({
    fileName: "homes.csv",
    fileBytes: 12_300,
    text,
  });
  if (!result.ok) throw new Error("the test file must open");
  return result.value;
}

const homes = opened(
  [
    "id,zip,price,city",
    ...Array.from(
      { length: 8 },
      (_, n) => `H-${n},8020${n},${400000 + n},Denver`,
    ),
  ].join("\n"),
);

describe("PreviewScreen", () => {
  it("shows the file, its size and the first six rows with plain column types", async () => {
    const { container } = render(
      <PreviewScreen
        file={homes}
        heading={createRef()}
        onCheck={vi.fn()}
        onChooseAnother={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("heading", { level: 1, name: "homes.csv" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("8 rows, 4 columns, 12 KB. These are the first 6 rows."),
    ).toBeInTheDocument();
    const table = screen.getByRole("table", {
      name: "The first rows of homes.csv",
    });
    expect(within(table).getAllByRole("row")).toHaveLength(7);
    expect(
      within(table).getByRole("columnheader", { name: /^zip\s*postal code$/ }),
    ).toBeInTheDocument();
    expect(
      within(table).getByRole("columnheader", { name: /^price\s*integer$/ }),
    ).toHaveClass("text-right");
    expect(
      within(table).getByRole("rowheader", { name: "7" }),
    ).toBeInTheDocument();
    expect(await axe.run(container)).toHaveNoViolations();
  });

  it("says what the AI checks receive before they run", () => {
    render(
      <PreviewScreen
        file={homes}
        heading={createRef()}
        onCheck={vi.fn()}
        onChooseAnother={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("region", { name: "What happens when you check it" }),
    ).toHaveTextContent(
      "The AI checks receive summaries of your columns, including their most common values, and the pairs of rows that look like duplicates.",
    );
  });

  it("checks the file or goes back", async () => {
    const user = userEvent.setup();
    const onCheck = vi.fn();
    const onChooseAnother = vi.fn();
    render(
      <PreviewScreen
        file={opened("a\n1\n")}
        heading={createRef()}
        onCheck={onCheck}
        onChooseAnother={onChooseAnother}
      />,
    );

    expect(screen.getByText(/This is the first row\./)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Check this file" }));
    await user.click(
      screen.getByRole("button", { name: "Choose another file" }),
    );
    expect(onCheck).toHaveBeenCalledOnce();
    expect(onChooseAnother).toHaveBeenCalledOnce();
  });
});
