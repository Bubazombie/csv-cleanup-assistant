import { describe, expect, it } from "vitest";

import { ANALYSIS_CONFIG } from "../config";
import { classifyValue } from "./classify";
import {
  digitMask,
  digitsOf,
  fillDigitMask,
  isValidEmail,
  looksLikePhone,
} from "./contacts";
import {
  formatIsoDate,
  isValidDate,
  readDate,
  renderDate,
  toDayNumber,
  toIsoDate,
} from "./dates";
import { missingKind } from "./missing";
import {
  numberFormatLabel,
  numberFormatOf,
  parseNumber,
  renderNumber,
  type ParsedNumber,
} from "./numbers";

function number(text: string): ParsedNumber {
  const parsed = parseNumber(text);
  if (parsed === null) throw new Error(`Expected ${text} to be a number`);
  return parsed;
}

describe("missingKind", () => {
  const tokens = ANALYSIS_CONFIG.missing.placeholderTokens;

  it.each([
    ["", "empty"],
    ["   ", "whitespace"],
    [" \t", "whitespace"],
    ["N/A", "placeholder"],
    [" null ", "placeholder"],
    ["NONE", "placeholder"],
    ["-", "placeholder"],
    ["?", "placeholder"],
    ["#N/A", "placeholder"],
    ["Denver", null],
    ["0", null],
    ["unknown", null],
  ])("classifies %j as %s", (value, kind) => {
    expect(missingKind(value, tokens)).toBe(kind);
  });
});

describe("parseNumber", () => {
  it.each([
    ["450000", 450_000, "0"],
    ["450,000", 450_000, "#,##0"],
    ["$450,000", 450_000, "$#,##0"],
    ["$1,200,000.00", 1_200_000, "$#,##0"],
    ["-$5", -5, "$0"],
    ["$-5", -5, "$0"],
    ["+2.5", 2.5, "0"],
    [".5", 0.5, "0"],
    ["12%", 12, "0%"],
    ["€30", 30, "€0"],
    ["£7.10", 7.1, "£0"],
  ])("reads %j", (text, value, label) => {
    const parsed = number(text);
    expect(parsed.value).toBe(value);
    expect(numberFormatLabel(numberFormatOf(parsed))).toBe(label);
  });

  it.each([
    "",
    "-",
    "$",
    "1,23",
    "1,2345",
    "5.",
    "--5",
    "-$-5",
    "+-5",
    "$5%",
    "1e3",
    "12 345",
    "abc",
  ])("rejects %j", (text) => {
    expect(parseNumber(text)).toBeNull();
  });
});

describe("number formats", () => {
  it("renders a number in another format, keeping its digits", () => {
    const plain = { symbol: null, grouped: false, percent: false };
    expect(
      renderNumber(number("$450,000"), plain, { dropZeroFraction: true }),
    ).toBe("450000");
    expect(
      renderNumber(number("450,000.00"), plain, { dropZeroFraction: true }),
    ).toBe("450000");
    expect(
      renderNumber(number("450,000.00"), plain, { dropZeroFraction: false }),
    ).toBe("450000.00");
    expect(
      renderNumber(number("$1234.5"), plain, { dropZeroFraction: true }),
    ).toBe("1234.5");
    expect(
      renderNumber(
        number("1234567"),
        { symbol: "$", grouped: true, percent: false },
        { dropZeroFraction: true },
      ),
    ).toBe("$1,234,567");
    expect(
      renderNumber(
        number("-.5"),
        { ...plain, percent: true },
        { dropZeroFraction: true },
      ),
    ).toBe("-0.5%");
    expect(
      renderNumber(
        number(".5"),
        { ...plain, grouped: true },
        { dropZeroFraction: false },
      ),
    ).toBe("0.5");
  });
});

describe("readDate", () => {
  it.each([
    ["2025-03-04", { year: 2025, month: 3, day: 4 }, "YYYY-MM-DD"],
    ["2025-3-4", { year: 2025, month: 3, day: 4 }, "YYYY-MM-DD"],
    ["2025/03/04", { year: 2025, month: 3, day: 4 }, "YYYY/MM/DD"],
    ["2025.03.04", { year: 2025, month: 3, day: 4 }, "YYYY.MM.DD"],
    ["Mar 4, 2025", { year: 2025, month: 3, day: 4 }, "Month D, YYYY"],
    ["Sept. 30 2025", { year: 2025, month: 9, day: 30 }, "Month D, YYYY"],
    ["March 4, 2025", { year: 2025, month: 3, day: 4 }, "Month D, YYYY"],
    ["4 March 2025", { year: 2025, month: 3, day: 4 }, "D Month YYYY"],
    ["29/02/2024", { year: 2024, month: 2, day: 29 }, "DD/MM/YYYY"],
  ])("reads %j", (text, date, format) => {
    expect(readDate(text, null)).toMatchObject({
      status: "resolved",
      date,
      format,
    });
  });

  it("records the order an unambiguous numeric date proves", () => {
    expect(readDate("03/15/2025", null)).toEqual({
      status: "resolved",
      date: { year: 2025, month: 3, day: 15 },
      format: "MM/DD/YYYY",
      evidence: "month-first",
      columnOrder: null,
    });
    expect(readDate("15.03.2025", null)).toMatchObject({
      format: "DD.MM.YYYY",
      evidence: "day-first",
    });
  });

  it("keeps a numeric date ambiguous until the column order is known", () => {
    expect(readDate("03/04/2025", null)).toEqual({
      status: "ambiguous",
      format: "MM/DD/YYYY or DD/MM/YYYY",
      asMonthFirst: { year: 2025, month: 3, day: 4 },
      asDayFirst: { year: 2025, month: 4, day: 3 },
    });
    expect(readDate("03/04/2025", "month-first")).toMatchObject({
      date: { year: 2025, month: 3, day: 4 },
      format: "MM/DD/YYYY",
      evidence: null,
      columnOrder: "month-first",
    });
    expect(readDate("03/04/2025", "day-first")).toMatchObject({
      date: { year: 2025, month: 4, day: 3 },
      format: "DD/MM/YYYY",
    });
  });

  it("does not credit the column order for a date whose day and month are equal", () => {
    expect(readDate("05/05/2025", "day-first")).toMatchObject({
      format: "DD/MM/YYYY",
      columnOrder: null,
    });
    expect(readDate("05/05/2025", "month-first")).toMatchObject({
      format: "MM/DD/YYYY",
      columnOrder: null,
    });
  });

  it("writes calendar dates in ISO form", () => {
    expect(formatIsoDate({ year: 2025, month: 3, day: 4 })).toBe("2025-03-04");
  });

  it("resolves a numeric date whose day and month are equal", () => {
    expect(readDate("05/05/2025", null)).toMatchObject({
      status: "resolved",
      date: { year: 2025, month: 5, day: 5 },
    });
  });

  it.each([
    "2025-02-30",
    "2023-02-29",
    "13/13/2025",
    "Foo 4, 2025",
    "Ma 4, 2025",
    "4 Smarch 2025",
    "0999-01-01",
    "2025",
    "03/04/25",
  ])("rejects %j", (text) => {
    expect(readDate(text, null)).toBeNull();
  });

  it("checks calendar validity", () => {
    expect(isValidDate({ year: 2000, month: 2, day: 29 })).toBe(true);
    expect(isValidDate({ year: 1900, month: 2, day: 29 })).toBe(false);
    expect(isValidDate({ year: 2025, month: 4, day: 31 })).toBe(false);
  });

  it("renders dates in numeric formats only", () => {
    const date = { year: 2025, month: 3, day: 4 };
    expect(renderDate(date, "YYYY-MM-DD")).toBe("2025-03-04");
    expect(renderDate(date, "MM/DD/YYYY")).toBe("03/04/2025");
    expect(renderDate(date, "DD.MM.YYYY")).toBe("04.03.2025");
    expect(renderDate(date, "Month D, YYYY")).toBeNull();
    expect(renderDate(date, "YYYY-MM/DD")).toBeNull();
  });

  it("converts between calendar dates and day numbers without a clock", () => {
    expect(toIsoDate(toDayNumber({ year: 2025, month: 3, day: 4 }))).toBe(
      "2025-03-04",
    );
    expect(toIsoDate(toDayNumber({ year: 2025, month: 3, day: 4 }) + 0.5)).toBe(
      "2025-03-04",
    );
  });
});

describe("contacts", () => {
  it.each([
    ["jane.doe@example.com", true],
    ["J.Doe+listings@mail.example.com", true],
    ["jane@example", false],
    ["jane@@example.com", false],
    ["jane..doe@example.com", false],
    ["jane doe@example.com", false],
    ["jane@-example.com", false],
  ])("validates the email %j", (text, valid) => {
    expect(isValidEmail(text)).toBe(valid);
  });

  it("recognises phone shapes", () => {
    expect(looksLikePhone("(303) 555-0142", { allowPlainDigits: false })).toBe(
      true,
    );
    expect(looksLikePhone("+1 303 555 0142", { allowPlainDigits: false })).toBe(
      true,
    );
    expect(looksLikePhone("3035550142", { allowPlainDigits: false })).toBe(
      false,
    );
    expect(looksLikePhone("3035550142", { allowPlainDigits: true })).toBe(true);
    expect(looksLikePhone("555-01", { allowPlainDigits: true })).toBe(false);
    expect(
      looksLikePhone("call 303-555-0142", { allowPlainDigits: true }),
    ).toBe(false);
    expect(looksLikePhone("1234567890123456", { allowPlainDigits: true })).toBe(
      false,
    );
  });

  it("masks and fills digits", () => {
    expect(digitsOf("(303) 555-0142")).toBe("3035550142");
    expect(digitMask("(303) 555-0142")).toBe("(NNN) NNN-NNNN");
    expect(fillDigitMask("3035550142", "(NNN) NNN-NNNN")).toBe(
      "(303) 555-0142",
    );
    expect(fillDigitMask("13035550142", "(NNN) NNN-NNNN")).toBeNull();
  });
});

describe("classifyValue", () => {
  it.each([
    ["TRUE", null, { type: "boolean", format: "true/false" }],
    ["no", null, { type: "boolean", format: "yes/no" }],
    ["jane@example.com", null, { type: "email", format: null }],
    ["https://example.com/a", null, { type: "url", format: null }],
    ["www.example.com", null, { type: "url", format: null }],
    ["3035550142", "phone", { type: "phone", format: "NNNNNNNNNN" }],
    ["303-555-0142", null, { type: "phone", format: "NNN-NNN-NNNN" }],
    ["80202", "postal-code", { type: "postal-code", format: "NNNNN" }],
    ["80202", null, { type: "integer", format: "0" }],
    ["80202-1234", null, { type: "postal-code", format: "NNNNN-NNNN" }],
    ["00481234", "identifier", { type: "identifier", format: "NNNNNNNN" }],
    ["481234", "identifier", { type: "identifier", format: "NNNNNN" }],
    ["00481234", null, { type: "identifier", format: "NNNNNNNN" }],
    ["CO-1042", null, { type: "identifier", format: "AA-NNNN" }],
    ["2025-03-04", null, { type: "date", format: "YYYY-MM-DD" }],
    ["12.5%", null, { type: "percentage", format: "0%" }],
    ["$450,000", null, { type: "currency", format: "$#,##0" }],
    ["450,000", null, { type: "integer", format: "#,##0" }],
    ["2.5", null, { type: "decimal", format: "0" }],
    ["Active", null, { type: "text", format: null }],
    ["1234 Maple St", "identifier", { type: "text", format: null }],
  ] as const)("classifies %j with hint %j", (text, hint, expected) => {
    expect(classifyValue(text, hint, null)).toEqual(expected);
  });

  it("labels ambiguous dates with the column order when it is known", () => {
    expect(classifyValue("03/04/2025", null, "month-first")).toEqual({
      type: "date",
      format: "MM/DD/YYYY",
    });
  });
});
