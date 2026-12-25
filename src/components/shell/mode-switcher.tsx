"use client";

import { useEffect, useRef } from "react";
import { useHotkeys } from "@/hooks/use-hotkeys";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { MODES, visibleModes } from "@/modes/registry";
import { useAppStore } from "@/store/app-store";
import { RAIL_CHARS, RailLabel, railItem } from "./rail-item";
import { useModeNav } from "./use-mode-nav";

/**
 * The modes in the rail (md+). Hover/focus prefetches the target mode's
 * feeds; keys 1–5 (6 for Professional Mode) switch instantly (registered here
 * only, so the phone tab bar doesn't double-bind them).
 */
export function ModeSwitcher({ className }: { className?: string }) {
  const { active, select, warm } = useModeNav();
  const t = useT();
  const modes = visibleModes(useAppStore((s) => s.professional));
  const currentRef = useRef<HTMLButtonElement>(null);

  useHotkeys(Object.fromEntries(modes.map((id) => [MODES[id].hotkey, () => select(id)])));

  // On a window so short that the modes scroll, the current one is in view.
  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: "nearest" });
  }, [active]);

  return (
    <nav data-tabs aria-label={t("Operating mode")} className={className}>
      {modes.map((id) => {
        const m = MODES[id];
        const Icon = m.Icon;
        const on = id === active;
        const label = t(m.label);
        return (
          <button
            key={id}
            data-mode={id}
            ref={on ? currentRef : undefined}
            type="button"
            onClick={() => select(id)}
            onPointerEnter={() => warm(id)}
            onFocus={() => warm(id)}
            aria-current={on ? "page" : undefined}
            title={`${label} — ${t(m.tagline)} (${m.hotkey})`}
            className={railItem(on)}
          >
            <Icon className={cn("size-[21px] shrink-0", on && "text-accent")} strokeWidth={1.75} aria-hidden />
            {/* The phone bar's short label where the full one doesn't fit ("Pro", "Aire"); the title has it in full. */}
            <RailLabel>{label.length > RAIL_CHARS ? t(m.short) : label}</RailLabel>
          </button>
        );
      })}
    </nav>
  );
}
