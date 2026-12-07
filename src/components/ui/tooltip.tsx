import { useEffect, useState, type ReactNode } from "react";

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
  /** "end" keeps the tooltip inside the right edge, for the last column of a table. */
  align: "center" | "end";
  onClick: () => void;
  className?: string;
  children: ReactNode;
}) {
  const [active, setActive] = useState({ hovered: false, focused: false });
  const [dismissed, setDismissed] = useState(false);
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

  const show = (part: "hovered" | "focused", event?: { target: Element }) => {
    if (part === "focused" && !event?.target.matches(":focus-visible")) return;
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
      onMouseEnter={() => show("hovered")}
      onMouseLeave={() => hide("hovered")}
      onFocus={(event) => show("focused", event)}
      onBlur={() => hide("focused")}
      className={`relative ${className}`}
    >
      {children}
      <span
        aria-hidden="true"
        data-motion
        data-visible={visible}
        className={`absolute top-full z-5 mt-2 w-max max-w-55 cursor-default rounded-tip bg-ink px-2.25 py-1.75 text-left text-12 leading-tip font-normal whitespace-normal text-white ${
          align === "end" ? "right-0" : "left-1/2 -translate-x-1/2"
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
