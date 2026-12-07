import { type ReactNode } from "react";

/** Who proposed a change: each source has its own color, always named in text as well. */
export type MarkTone = "rule" | "ai";

const TONE_TEXT: Record<MarkTone, string> = {
  rule: "text-rule",
  ai: "text-ai",
};

const TONE_STRIKE: Record<MarkTone, string> = {
  rule: "decoration-rule",
  ai: "decoration-ai",
};

export const TONE_TINT: Record<MarkTone, string> = {
  rule: "bg-rule-tint",
  ai: "bg-ai-tint",
};

export const TONE_RING: Record<MarkTone, string> = {
  rule: "ring-rule",
  ai: "ring-ai",
};

const SIZES = {
  /** In a table cell. */
  cell: { after: "", before: "text-12 text-muted" },
  /** In the review panel, a little larger. */
  panel: { after: "", before: "text-13 text-muted" },
  /** In the legend, the same size on both lines. */
  legend: { after: "", before: "" },
} as const;

/**
 * A proposed change as a proofreader writes it: the new value in the source's color over
 * the old value struck through. An empty old value reads "empty", in italics.
 */
export function ChangeMarkLines({
  after,
  before,
  tone,
  size,
}: {
  after: ReactNode;
  before: string;
  tone: MarkTone;
  size: keyof typeof SIZES;
}) {
  return (
    <>
      <span className={`font-medium ${TONE_TEXT[tone]} ${SIZES[size].after}`}>
        {after}
      </span>
      <s
        className={`${TONE_STRIKE[tone]} ${SIZES[size].before} ${before === "" ? "italic" : ""}`}
      >
        {before === "" ? "empty" : before}
      </s>
    </>
  );
}
