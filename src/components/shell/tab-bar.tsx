"use client";

import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { MODES, visibleModes } from "@/modes/registry";
import { useAppStore } from "@/store/app-store";
import { fitLabel } from "./fit";
import { useModeNav } from "./use-mode-nav";

/**
 * Phone navigation (< md): the modes (five, six with Professional Mode on) in a fixed bottom bar, safe-area
 * padded, in the frame's colours. Its height is `--tabbar-h`, which page shells pad by.
 */
export function TabBar() {
  const { active, select, warm } = useModeNav();
  const t = useT();
  const modes = visibleModes(useAppStore((s) => s.professional));

  return (
    <nav
      data-chrome
      aria-label={t("Operating mode")}
      className="on-frame fixed inset-x-0 bottom-0 z-40 h-[var(--tabbar-h)] border-t border-line pr-[max(4px,env(safe-area-inset-right))] pb-[max(4px,env(safe-area-inset-bottom))] pl-[max(4px,env(safe-area-inset-left))] [--focus-offset:-3px] md:hidden"
    >
      <div data-tabs className="grid h-full pt-1" style={{ gridTemplateColumns: `repeat(${modes.length}, minmax(0, 1fr))` }}>
        {modes.map((id) => {
          const m = MODES[id];
          const Icon = m.Icon;
          const on = id === active;
          return (
            <button
              key={id}
              data-mode={id}
              type="button"
              // The finger is down for a tenth of a second before it counts as a press: what the mode asks for is on its way by then.
              onPointerDown={() => id !== active && warm(id)}
              onClick={() => select(id)}
              aria-current={on ? "page" : undefined}
              title={`${t(m.label)} — ${t(m.tagline)}`}
              className={cn(
                "flex min-w-0 flex-col items-center justify-center gap-1 rounded-[9px] text-xs leading-[1.18] transition-colors [--text-xs:min(0.75rem,14px)]",
                on ? "bg-surface-3 font-[650] text-ink forced-colors:border-2" : "font-medium text-ink-2 active:text-ink",
              )}
            >
              <Icon className={cn("size-[22px] shrink-0", on && "text-accent")} strokeWidth={1.75} aria-hidden />
              <span className="@container w-full px-0.5">
                <span className="block truncate" style={{ fontSize: fitLabel(t(m.short), "var(--text-xs)") }}>
                  {t(m.short)}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
