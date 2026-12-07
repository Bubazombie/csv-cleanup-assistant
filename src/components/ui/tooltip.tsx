import { useEffect, useState, type ReactNode } from "react";

type Placement = "center" | "start" | "end";

const PLACEMENT: Record<Placement, string> = {
  center: "left-1/2 -translate-x-1/2",
  start: "left-0",
  end: "right-0",
};

/** Half the tooltip's widest size, max-w-55. */
const HALF_WIDTH = 110;

/**
 * A small button with a tooltip that shows on hover and on keyboard focus, stays while the
 * pointer is over it, and hides with Esc until the next hover or focus (WCAG 1.4.13). The
 * tooltip repeats what the accessible name says, so it is hidden from assistive technology.
 * Its `data-visible` attribute lets a sticky container rise above its neighbours while it shows.
 */
export function TooltipButton({
  label,
  tip,
  align,
  onClick,
  className = "",
  children,
}: {
  label: string;
  tip: string;
  /**
   * Where the tooltip sits under the button by default. Inside an element marked
   * `data-tooltip-bounds`, it moves to stay within that element's edges.
   */
  align: "center" | "end";
  onClick: () => void;
  className?: string;
  children: ReactNode;
}) {
  const [active, setActive] = useState({ hovered: false, focused: false });
  const [dismissed, setDismissed] = useState(false);
  const [placement, setPlacement] = useState<Placement>(align);
  const engaged = active.hovered || active.focused;

  useEffect(() => {
    if (!engaged || dismissed) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setDismissed(true);
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [engaged, dismissed]);

  const show = (part: "hovered" | "focused", button: HTMLElement) => {
    if (part === "focused" && !button.matches(":focus-visible")) return;
    setPlacement(placeWithin(button, align));
    setDismissed(false);
    setActive((current) => ({ ...current, [part]: true }));
  };
  const hide = (part: "hovered" | "focused") =>
    setActive((current) => ({ ...current, [part]: false }));
  const visible = engaged && !dismissed;

  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      onMouseEnter={(event) => show("hovered", event.currentTarget)}
      onMouseLeave={() => hide("hovered")}
      onFocus={(event) => show("focused", event.currentTarget)}
      onBlur={() => hide("focused")}
      className={`relative ${className}`}
    >
      {children}
      <span
        aria-hidden="true"
        data-motion
        data-visible={visible}
        className={`absolute top-full z-5 mt-2 w-max max-w-55 cursor-default rounded-tip bg-ink px-2.25 py-1.75 text-left text-12 leading-tip font-normal whitespace-normal text-white ${
          PLACEMENT[placement]
        } ${
          visible
            ? "pointer-events-auto translate-y-0 opacity-100"
            : "pointer-events-none -translate-y-0.75 opacity-0"
        } before:absolute before:inset-x-0 before:-top-2.5 before:h-2.5`}
      >
        {tip}
      </span>
    </button>
  );
}

/** Keeps a centred tooltip inside the nearest bounds, where a scrolling table would clip it. */
function placeWithin(button: HTMLElement, align: Placement): Placement {
  const bounds = button
    .closest("[data-tooltip-bounds]")
    ?.getBoundingClientRect();
  if (bounds === undefined || align !== "center") return align;
  const rect = button.getBoundingClientRect();
  const middle = rect.left + rect.width / 2;
  if (middle + HALF_WIDTH > bounds.right) return "end";
  if (middle - HALF_WIDTH < bounds.left) return "start";
  return "center";
}
