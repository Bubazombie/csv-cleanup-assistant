import { useCallback, useState } from "react";

/**
 * Text for one polite live region that stays mounted across steps. Saying the same thing twice
 * still changes the text, so screen readers announce it again.
 */
export function useAnnouncer(): [string, (message: string) => void] {
  const [state, setState] = useState({ text: "", count: 0 });
  const announce = useCallback(
    (message: string) =>
      setState(({ count }) => ({ text: message, count: count + 1 })),
    [],
  );
  return [state.text + (state.count % 2 === 0 ? "" : " "), announce];
}
