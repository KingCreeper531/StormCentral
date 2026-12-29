/** One line of the map's key (./key-panel): a mark, and what it means. */
export function Sign({ mark, children }: { mark: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2.5">
      <span className="grid w-7 shrink-0 place-items-center text-ink" aria-hidden>
        {mark}
      </span>
      {children}
    </li>
  );
}
