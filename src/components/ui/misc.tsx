import { whyFailed } from "@/lib/api/http";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton", className)} aria-hidden />;
}

export function EmptyState({ icon, title, children }: { icon?: React.ReactNode; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1.5 py-8 text-center">
      {icon}
      <p className="text-sm font-semibold text-ink">{title}</p>
      {children && <div className="note max-w-sm">{children}</div>}
    </div>
  );
}

/** `what` is English ("the forecast") and translated here, like the reason. */
export function ErrorNote({ error, what }: { error: unknown; what: string }) {
  const t = useT();
  return (
    <p className="rounded-[var(--radius-control)] border border-nogo/30 bg-nogo/10 px-3 py-2 text-xs text-ink-2">
      {t("Couldn't load {what}.", { what: t(what) })} {t(whyFailed(error))}
    </p>
  );
}

/** Profile picture, or an initial-letter avatar on a flat, user-specific hue. */
export function Avatar({ name, hue, size = 32, src }: { name: string; hue: number; size?: number; src?: string | null }) {
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element -- tiny same-origin image; next/image adds nothing here
    return <img src={src} alt="" aria-hidden width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />;
  }
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-full font-semibold text-white/90"
      style={{ width: size, height: size, fontSize: size * 0.42, background: `hsl(${hue} 35% 32%)` }}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}
