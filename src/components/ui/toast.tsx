import { useEffect } from "react";

const TOAST_MS = 4500;

/**
 * A short note at the bottom of the screen that goes away by itself. It is not a live region:
 * whoever shows it also announces the message, once.
 */
export function Toast({
  message,
  onDone,
}: {
  message: string;
  onDone: () => void;
}) {
  useEffect(() => {
    const timer = window.setTimeout(onDone, TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [message, onDone]);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-10 flex justify-center px-4">
      <p
        key={message}
        className="pointer-events-auto m-0 max-w-140 enter rounded-panel bg-ink px-4 py-3 text-14 leading-toast text-white shadow-toast"
      >
        {message}
      </p>
    </div>
  );
}
