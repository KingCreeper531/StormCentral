/** A figure with its label, and a row of a dense list: only panels and dialogs that load later have them. */
import { cn } from "@/lib/utils";

export function Stat({ label, value, sub, className }: { label: React.ReactNode; value: React.ReactNode; sub?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <p className="label">{label}</p>
      <p className="mt-0.5 truncate text-lg font-medium text-ink tabular">{value}</p>
      {sub && <p className="truncate text-xs text-ink-3 tabular">{sub}</p>}
    </div>
  );
}

/** Key–value row for dense lists (label left, value right, hairline between rows). */
export function Row({ label, value, sub, className }: { label: React.ReactNode; value: React.ReactNode; sub?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-4 py-2", className)}>
      <span className="min-w-0 text-sm text-ink-2">{label}</span>
      <span className="text-right">
        <span className="text-sm font-semibold text-ink tabular">{value}</span>
        {sub && <span className="block text-[0.8125rem] text-ink-2 tabular">{sub}</span>}
      </span>
    </div>
  );
}
