"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { usePanelFocus } from "@/hooks/use-panel-focus";
import { useT } from "@/lib/i18n/use-t";
import { MAP_OVERLAY } from "../map/layers/mark-dom";
import type { ToolList } from "./tools";

/**
 * On the time bar where there's room above it. On a small phone or with large text there isn't: then it slides down over
 * the bar and the sheet, or its first tools would lie above the screen. That's what the shrinking line below it is for.
 */
export function ToolsMenuBox({ button, barTop, onClose, list }: { button: React.RefObject<HTMLButtonElement | null>; barTop: number; onClose: () => void; list: ToolList }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  usePanelFocus(box, "tools");
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const at = e.target as Node;
      if (!box.current?.contains(at) && !button.current?.contains(at)) onClose();
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [button, onClose]);
  return createPortal(
    <div className="pointer-events-none fixed top-[calc(var(--topbar-h)+var(--over-h,0px)+8px)] right-[max(12px,env(safe-area-inset-right))] bottom-[calc(var(--tabbar-h)+8px)] z-40 flex max-w-[calc(100%-24px)] flex-col justify-end">
      <div ref={box} tabIndex={-1} role="group" aria-label={t("Tools")} {...MAP_OVERLAY} className="on-frame map-card pointer-events-auto max-h-full w-max max-w-full shrink-0 overflow-y-auto py-1 shadow-xl outline-none">
        {list.map(({ id, Icon, label, on, press, disabled }) => (
          <button
            key={id}
            type="button"
            aria-pressed={on}
            disabled={disabled}
            onClick={() => {
              // Focus goes back to "Tools" first, so what opens next returns there when it closes.
              button.current?.focus({ preventScroll: true });
              onClose();
              press();
            }}
            className="flex min-h-12 w-full items-center gap-3 px-3.5 text-left text-sm font-medium text-ink transition-colors hover:bg-surface-3 disabled:opacity-45 aria-pressed:text-accent [--focus-offset:-3px]"
          >
            <Icon className="size-5 shrink-0" aria-hidden />
            {t(label)}
          </button>
        ))}
      </div>
      <div className="min-h-0" style={{ flexBasis: `calc(100dvh - ${barTop}px - var(--tabbar-h))` }} />
    </div>,
    document.body,
  );
}
