import { useEffect, useRef, type ReactNode, type RefObject } from "react";

/**
 * A modal dialog on the native element, so the browser keeps focus inside it and closes it
 * with Esc. Focus moves to `initialFocus` when it opens and back to `returnFocus` when it
 * closes.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  initialFocus,
  returnFocus,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  initialFocus: RefObject<HTMLElement | null>;
  returnFocus: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (element === null) return;
    if (open && !element.open) {
      element.showModal();
      initialFocus.current?.focus();
    } else if (!open && element.open) {
      element.close();
    }
  }, [open, initialFocus]);

  useEffect(() => {
    if (!open) return;
    const target = returnFocus.current;
    return () => target?.focus();
  }, [open, returnFocus]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="dialog-title"
      aria-describedby="dialog-text"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-105 enter rounded-dialog bg-white p-6 text-ink shadow-dialog backdrop:bg-ink/38"
    >
      <h2 id="dialog-title" className="m-0 text-20 font-bold tracking-heading">
        {title}
      </h2>
      <p id="dialog-text" className="mt-2 mb-5 text-15 leading-body text-muted">
        {description}
      </p>
      <div className="flex flex-wrap justify-end gap-2">{children}</div>
    </dialog>
  );
}
