/** A setting's words, and its choices beside or under them. */
export function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div data-row className="flex flex-col gap-1.5 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <span className="text-sm text-ink">{label}</span>
      <div className="min-w-0 sm:w-80">{children}</div>
    </div>
  );
}
