import { type Column } from "../model/dataset";
import { type Issue, type IssueKind } from "../model/issue";
import {
  NUMERIC_COLUMN_TYPES,
  type ColumnProfile,
} from "../profile/column-profile";
import { headerHint, valueMatchesType } from "../profile/profile-columns";
import { classifyValue } from "../values/classify";
import { formatIsoDate, readDate, renderDate } from "../values/dates";
import {
  numberFormatOf,
  parseNumber,
  renderNumber,
  type NumberFormat,
  type ParsedNumber,
} from "../values/numbers";
import {
  cellIssue,
  presentCells,
  profiledColumns,
  quoted,
  type Detector,
  type DetectorInput,
} from "./detector";

const DETECTOR = "type-mismatch";

type Cell = ReturnType<typeof presentCells>[number];
type Dominant = ColumnProfile["formats"][number];
type ColumnContext = {
  input: DetectorInput;
  column: Column;
  profile: ColumnProfile;
  dominant: Dominant;
  cells: Cell[];
};

/**
 * Values in a numeric or date column that do not match the column's dominant type or format.
 * A value is rewritten only when the result is certain; anything else is flagged.
 */
export const typeMismatch: Detector = {
  name: DETECTOR,
  detect: (input) =>
    profiledColumns(input)
      .filter(
        ({ profile }) =>
          profile.matchShare >= input.config.dominantType.minShare,
      )
      .flatMap(({ column, profile }) => {
        const [dominant] = profile.formats;
        if (dominant === undefined) return [];
        const context = {
          input,
          column,
          profile,
          dominant,
          cells: presentCells(input, column),
        };
        if (NUMERIC_COLUMN_TYPES.includes(profile.inferredType))
          return numericIssues(context);
        return profile.inferredType === "date" ? dateIssues(context) : [];
      }),
};

function numericIssues(context: ColumnContext): Issue[] {
  const { input, column, profile, dominant, cells } = context;
  const hint = headerHint(column.name, input.config);
  const example = quoted(dominant.example);

  return cells.flatMap((cell) => {
    const valueClass = classifyValue(cell.text, hint, null);
    if (
      valueMatchesType(valueClass.type, profile.inferredType) &&
      valueClass.format === dominant.format
    ) {
      return [];
    }
    const number = parseNumber(cell.text);
    if (number === null) {
      return [
        flag(
          context,
          cell,
          "suspicious",
          "is not a number, unlike most values in this column.",
        ),
      ];
    }
    const target = targetFormat(dominant);
    const conflict = numberConflict(number, target, profile);
    if (conflict !== null)
      return [flag(context, cell, conflict.kind, conflict.message)];

    const to = renderNumber(number, target, {
      dropZeroFraction: profile.inferredType === "integer",
    });
    if (to === cell.text) return [];
    return [
      fix(context, cell, to, {
        message: `is written differently from most numbers in this column, such as ${example}.`,
        rationale: `Writes the number like most values in this column, for example ${example}.`,
      }),
    ];
  });
}

/** The dominant format's own example is a number in that format, so it carries the target format. */
function targetFormat(dominant: Dominant): NumberFormat {
  const example = parseNumber(dominant.example);
  if (example === null) {
    throw new Error(
      "The dominant format of a numeric column must come from a number",
    );
  }
  return numberFormatOf(example);
}

function numberConflict(
  number: ParsedNumber,
  target: NumberFormat,
  profile: ColumnProfile,
): { kind: IssueKind; message: string } | null {
  if (target.percent && !number.percent) {
    return {
      kind: "format",
      message:
        "has no percent sign, so it could be a percentage or a fraction.",
    };
  }
  if (number.percent && !target.percent) {
    return {
      kind: "format",
      message: "is a percentage in a column of plain numbers.",
    };
  }
  if (
    number.symbol !== null &&
    target.symbol !== null &&
    number.symbol !== target.symbol
  ) {
    return {
      kind: "format",
      message: `uses ${number.symbol} while the column uses ${target.symbol}.`,
    };
  }
  if (profile.inferredType === "integer" && /[1-9]/.test(number.fraction)) {
    return {
      kind: "suspicious",
      message: "has a fractional part in a column of whole numbers.",
    };
  }
  return null;
}

function dateIssues(context: ColumnContext): Issue[] {
  const { profile, dominant, cells } = context;
  const example = quoted(dominant.example);

  return cells.flatMap((cell) => {
    const reading = readDate(cell.text, profile.dateOrder);
    if (reading === null) {
      return [
        flag(
          context,
          cell,
          "suspicious",
          "is not a valid date, unlike most values in this column.",
        ),
      ];
    }
    if (reading.format === dominant.format) return [];
    if (reading.status === "ambiguous") {
      const monthFirst = formatIsoDate(reading.asMonthFirst);
      const dayFirst = formatIsoDate(reading.asDayFirst);
      return [
        flag(
          context,
          cell,
          "format",
          `could be ${monthFirst} or ${dayFirst}, and the column's other dates do not settle which.`,
        ),
      ];
    }
    const to = renderDate(reading.date, dominant.format);
    if (to === null) {
      return [
        flag(
          context,
          cell,
          "format",
          `is written differently from most dates in this column, such as ${example}.`,
        ),
      ];
    }
    if (to === cell.text) return [];
    const orderNote =
      reading.columnOrder === null
        ? ""
        : ` The column's unambiguous dates are ${reading.columnOrder}, so this one is read the same way.`;
    return [
      fix(context, cell, to, {
        message: `is written differently from most dates in this column, such as ${example}.`,
        rationale: `Writes the date like most dates in this column, for example ${example}.${orderNote}`,
      }),
    ];
  });
}

function flag(
  context: ColumnContext,
  cell: Cell,
  kind: IssueKind,
  problem: string,
): Issue {
  return cellIssue({
    detector: DETECTOR,
    kind,
    confidence: context.input.config.typeMismatch.flagConfidence,
    row: cell.row,
    column: context.column,
    from: cell.value,
    message: `${quoted(cell.value)} ${problem}`,
  });
}

function fix(
  context: ColumnContext,
  cell: Cell,
  to: string,
  text: { message: string; rationale: string },
): Issue {
  return cellIssue({
    detector: DETECTOR,
    kind: "format",
    confidence: context.input.config.typeMismatch.fixConfidence,
    row: cell.row,
    column: context.column,
    from: cell.value,
    message: `${quoted(cell.value)} ${text.message}`,
    fix: { to, rationale: text.rationale },
  });
}
