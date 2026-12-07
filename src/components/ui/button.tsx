import { type ComponentPropsWithRef } from "react";

/**
 * Colors, borders and hover tints of each button style. Size, padding and weight vary with
 * the place a button sits in, so callers add them.
 */
export const BUTTON_VARIANTS = {
  /** The main action of a view. */
  dark: "rounded-control border border-ink bg-ink text-white hover:enabled:shadow-hover-dark",
  /** A secondary action next to a main one. */
  light:
    "rounded-control border border-line-strong bg-white hover:enabled:shadow-hover-light disabled:text-disabled",
  /** A secondary action that stands alone. */
  outline:
    "rounded-control border border-ink bg-white hover:enabled:shadow-hover-light",
  /** A quiet action, such as leaving the current view. */
  ghost:
    "rounded-control border-0 bg-transparent text-muted hover:enabled:shadow-hover-light",
  /** An action that reads as a link inside text. */
  link: "border-0 bg-transparent text-ai underline decoration-1 underline-offset-3 hover:text-ink hover:decoration-2",
} as const;

export type ButtonVariant = keyof typeof BUTTON_VARIANTS;

export type ButtonProps = ComponentPropsWithRef<"button"> & {
  variant: ButtonVariant;
};

/** A button whose type defaults to "button", so it never submits a form by accident. */
export function Button({
  variant,
  className = "",
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`${BUTTON_VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
}
