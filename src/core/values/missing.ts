export type MissingKind = "empty" | "whitespace" | "placeholder";

export function missingKind(
  value: string,
  placeholderTokens: readonly string[],
): MissingKind | null {
  if (value === "") return "empty";
  const trimmed = value.trim();
  if (trimmed === "") return "whitespace";
  return placeholderTokens.includes(trimmed.toLowerCase())
    ? "placeholder"
    : null;
}
