import { type ReactNode } from "react";

import { Wordmark } from "./wordmark";

/** The top bar with the wordmark, and whatever a step adds to it. */
export function AppBar({
  taglineOnNarrow,
  children,
}: {
  taglineOnNarrow: boolean;
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-line py-2 pr-3 pl-4 md:gap-x-7 md:gap-y-3 md:px-7 md:py-3">
      <Wordmark taglineOnNarrow={taglineOnNarrow} />
      {children}
    </header>
  );
}
