export function EmptyState({ icon, title, children }: { icon?: React.ReactNode; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1.5 py-8 text-center">
      {icon}
      <p className="text-sm font-semibold text-ink">{title}</p>
      {children && <div className="note max-w-sm">{children}</div>}
    </div>
  );
}
