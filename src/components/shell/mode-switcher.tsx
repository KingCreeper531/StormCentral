"use client";

import { useHotkeys } from "@/hooks/use-hotkeys";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { MODES, visibleModes } from "@/modes/registry";
import { useAppStore } from "@/store/app-store";
import { useModeNav } from "./use-mode-nav";

/**
 * Desktop mode tabs (md+), rendered in the top bar. Underline tabs whose
 * accent rule sits on the bar's bottom edge. Below xl (tablets, phones in
 * landscape) the short tab-bar label stacks under the icon, since a tooltip
 * never shows on touch; xl+ puts the full label beside it, unless the bar is short of room. Hover/focus prefetches
 * the target mode's feeds; keys 1–5 (6 for Professional Mode) switch instantly (registered here only,
 * so the phone tab bar doesn't double-bind them).
 */
export function ModeSwitcher({ className }: { className?: string }) {
  const { active, select, warm } = useModeNav();
  const t = useT();
  const modes = visibleModes(useAppStore((s) => s.professional));

  useHotkeys(Object.fromEntries(modes.map((id) => [MODES[id].hotkey, () => select(id)])));

  return (
    <nav aria-label={t("Operating mode")} className={cn("items-stretch", className)}>
      {modes.map((id) => {
        const m = MODES[id];
        const Icon = m.Icon;
        const on = id === active;
        return (
          <button
            key={id}
            type="button"
            onClick={() => select(id)}
            onPointerEnter={() => warm(id)}
            onFocus={() => warm(id)}
            aria-current={on ? "page" : undefined}
            title={`${t(m.label)} — ${t(m.tagline)} (${m.hotkey})`}
            className={cn(
              "relative flex flex-col items-center justify-center gap-1 px-2 font-medium whitespace-nowrap transition-colors pointer-coarse:min-w-11 xl:not-group-data-tight/bar:flex-row xl:not-group-data-tight/bar:gap-1.5 xl:not-group-data-tight/bar:px-2.5",
              on ? "text-ink" : "text-ink-3 hover:text-ink-2",
            )}
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            <span className="text-[11px] leading-none xl:not-group-data-tight/bar:hidden">{t(m.short)}</span>
            <span className="hidden text-[13px] xl:not-group-data-tight/bar:inline">{t(m.label)}</span>
            {on && <span aria-hidden className="absolute inset-x-2.5 bottom-0 h-0.5 bg-accent" />}
          </button>
        );
      })}
    </nav>
  );
}
