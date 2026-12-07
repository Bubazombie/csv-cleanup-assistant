type Padding = {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
};

const NO_PADDING: Padding = { top: 0, bottom: 0, left: 0, right: 0 };

/**
 * Scrolls a box just enough to show an element, keeping it clear of sticky parts given as
 * padding. Smooth unless the user asked for reduced motion.
 */
export function reveal(
  element: Element | null | undefined,
  box: HTMLElement | null,
  padding: Padding = NO_PADDING,
  sideways = false,
) {
  if (element === null || element === undefined || box === null) return;
  const target = element.getBoundingClientRect();
  const frame = box.getBoundingClientRect();
  let top = box.scrollTop;
  let left = box.scrollLeft;
  if (target.top < frame.top + padding.top)
    top -= frame.top + padding.top - target.top;
  else if (target.bottom > frame.bottom - padding.bottom)
    top += target.bottom - (frame.bottom - padding.bottom);
  if (sideways && target.left < frame.left + padding.left)
    left -= frame.left + padding.left - target.left;
  else if (sideways && target.right > frame.right - padding.right)
    left += target.right - (frame.right - padding.right);
  if (top === box.scrollTop && left === box.scrollLeft) return;
  box.scrollTo?.({ top, left, behavior: scrollBehavior() });
}

/** Smooth scrolling, unless the user asked for reduced motion. */
export function scrollBehavior(): ScrollBehavior {
  const reduce = window.matchMedia?.(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  return reduce === true ? "auto" : "smooth";
}
