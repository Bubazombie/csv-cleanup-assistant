/** Whitespace other than line breaks, which can be meaningful inside a value. */
const HORIZONTAL_WHITESPACE = /[^\S\r\n]+/g;

/** Turns runs of spaces, tabs and non-breaking spaces into one space and trims the ends. */
export function normalizeWhitespace(value: string): string {
  return value.replace(HORIZONTAL_WHITESPACE, " ").trim();
}

export function whitespaceProblems(value: string): string[] {
  const problems: [boolean, string][] = [
    [/^\s/.test(value), "leading whitespace"],
    [/\s$/.test(value), "trailing whitespace"],
    [/\S[^\S\r\n]{2,}\S/.test(value), "repeated spaces"],
    [value.includes(" "), "non-breaking spaces"],
    [value.includes("\t"), "tabs"],
  ];
  return problems.flatMap(([present, problem]) => (present ? [problem] : []));
}

/** Joins words as "a", "a and b" or "a, b and c". */
export function listInWords(words: readonly string[]): string {
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words.slice(-1).join("")}`;
}

/**
 * A key that ignores letter case, spacing and punctuation, so "Active", " active" and
 * "ACTIVE." collide while "ACT" and "Active" do not.
 */
export function fingerprint(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, "");
}
