import { describe, expect, it, vi } from "vitest";

import { LIMITS } from "@/core/limits";
import { csvFile } from "@/features/testing/fake-services";

import { openFile } from "./open-file";
import { prepareFile, type PrepareFile } from "./prepare-file";

const prepare: PrepareFile = (request) => Promise.resolve(prepareFile(request));

describe("openFile", () => {
  it("parses a CSV, runs the rules and finds near-duplicate candidates", async () => {
    const result = await openFile(
      csvFile("city,price\nDenver ,1\nBoulder,2\n", "homes.csv"),
      prepare,
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toMatchObject({
      fileName: "homes.csv",
      fileBytes: 31,
      profiles: [expect.anything(), expect.anything()],
      nearDuplicates: [],
    });
    expect(result.value.ruleIssues.map((issue) => issue.detector)).toEqual([
      "whitespace",
    ]);
  });

  it("keeps parse issues with the rule issues, in file order", async () => {
    const result = await openFile(csvFile("a,b\n1\n2,3\n"), prepare);

    expect(result.ok && result.value.ruleIssues[0]?.detector).toBe("short-row");
  });

  it("accepts a file typed as CSV whatever its name", async () => {
    const file = new File(["a\n1\n"], "export", { type: "text/csv" });

    expect((await openFile(file, prepare)).ok).toBe(true);
  });

  it("refuses other files and files over the size limit before reading them", async () => {
    const read = vi.fn(prepare);
    const sheet = new File(["x"], "book.xlsx", { type: "application/zip" });
    const large = csvFile("a\n1\n");
    Object.defineProperty(large, "size", { value: LIMITS.maxFileBytes + 1 });

    expect(await openFile(sheet, read)).toEqual({
      ok: false,
      error: { kind: "not-csv", fileName: "book.xlsx" },
    });
    expect(await openFile(large, read)).toEqual({
      ok: false,
      error: {
        kind: "too-large",
        fileName: "data.csv",
        bytes: LIMITS.maxFileBytes + 1,
        limit: LIMITS.maxFileBytes,
      },
    });
    expect(read).not.toHaveBeenCalled();
  });

  it("reports a file that cannot be read", async () => {
    const broken = csvFile("a\n1\n");
    Object.defineProperty(broken, "text", {
      value: () => Promise.reject(new Error("gone")),
    });

    expect(await openFile(broken, prepare)).toEqual({
      ok: false,
      error: { kind: "unreadable", fileName: "data.csv" },
    });
  });

  it("explains parse failures", async () => {
    const result = await openFile(csvFile("a,b\n"), prepare);

    expect(result).toEqual({
      ok: false,
      error: { kind: "no-data-rows", fileName: "data.csv" },
    });
  });
});
