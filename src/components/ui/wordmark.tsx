/** The product name with its proof-sheet highlight, and the tagline on wide screens. */
export function Wordmark({ taglineOnNarrow }: { taglineOnNarrow: boolean }) {
  return (
    <div className="flex items-baseline gap-2.5">
      <span className="highlight-band px-1.25 text-26 font-bold tracking-brand">
        Galley
      </span>
      <span
        className={`text-14 text-muted ${taglineOnNarrow ? "" : "hidden md:inline"}`}
      >
        CSV proofreading
      </span>
    </div>
  );
}
